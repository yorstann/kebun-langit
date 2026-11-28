// Island generation, the block store, and the merged voxel meshes drawn from it.

import * as THREE from 'three';
import { CONFIG } from './config.js';
import { BLOCK, blockInfo, isProp, isSolidId } from './blocks.js';
import { Rng, hash2, makeNoise2D } from './random.js';

const W = CONFIG.world;
const MIN_Y = -W.originY;
const MAX_Y = W.gridY - W.originY - 1;
const MIN_X = -W.originX;
const MAX_X = W.gridX - W.originX - 1;
const MIN_Z = -W.originZ;
const MAX_Z = W.gridZ - W.originZ - 1;

// Cube faces: unit offsets, baked light per face, and winding that faces outward.
const FACES = [
  { n: [0, 1, 0], shade: 1.05, q: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], shade: 0.62, q: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [1, 0, 0], shade: 0.94, q: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], shade: 0.82, q: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 0, 1], shade: 0.99, q: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], shade: 0.75, q: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

// Collects flat-shaded triangles into one buffer, so a whole chunk is a single draw call.
class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.triangles = 0;
  }

  get empty() {
    return this.triangles === 0;
  }

  quad(a, b, c, d, nx, ny, nz, color) {
    const p = this.positions;
    const n = this.normals;
    const col = this.colors;
    for (const point of [a, b, c, a, c, d]) {
      p.push(point[0], point[1], point[2]);
      n.push(nx, ny, nz);
      col.push(color.r, color.g, color.b);
    }
    this.triangles += 2;
  }

  // A free-standing box, used for props (stems, petals, berries, grass blades).
  box(cx, cy, cz, sx, sy, sz, color) {
    const x0 = cx - sx / 2;
    const x1 = cx + sx / 2;
    const y0 = cy - sy / 2;
    const y1 = cy + sy / 2;
    const z0 = cz - sz / 2;
    const z1 = cz + sz / 2;
    const at = ([ox, oy, oz]) => [ox ? x1 : x0, oy ? y1 : y0, oz ? z1 : z0];
    for (const face of FACES) {
      const [a, b, c, d] = face.q.map(at);
      this.quad(
        a, b, c, d,
        face.n[0], face.n[1], face.n[2],
        shadeColor(color, face.shade),
      );
    }
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

const scratch = new THREE.Color();

function shadeColor(color, shade) {
  return scratch.copy(color).multiplyScalar(shade);
}

function faceColor(id, faceIndex, x, y, z, seed) {
  const info = blockInfo(id);
  const base = new THREE.Color(faceIndex === 0 ? info.topColor : info.color);
  const grain = 0.93 + hash2(x * 7 + faceIndex, z * 13 + y * 3, seed) * 0.14;
  return base.multiplyScalar(grain * FACES[faceIndex].shade);
}

export class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.blocks = new Uint8Array(W.gridX * W.gridY * W.gridZ);
    this.mass = 0;
    this.spawn = { x: 0.5, y: 3, z: 0.5 };
    this.features = { sunflowers: [], dewBushes: [], crystals: [] };
    this.generate();
  }

  index(x, y, z) {
    return ((y + W.originY) * W.gridZ + (z + W.originZ)) * W.gridX + (x + W.originX);
  }

  inBounds(x, y, z) {
    return x >= MIN_X && x <= MAX_X && y >= MIN_Y && y <= MAX_Y && z >= MIN_Z && z <= MAX_Z;
  }

  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return BLOCK.AIR;
    return this.blocks[this.index(x, y, z)];
  }

  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return false;
    this.blocks[this.index(x, y, z)] = id;
    return true;
  }

  isSolid(x, y, z) {
    return isSolidId(this.get(x, y, z));
  }

  surfaceY(x, z) {
    for (let y = MAX_Y; y >= MIN_Y; y--) {
      if (isSolidId(this.get(x, y, z))) return y;
    }
    return MIN_Y;
  }

  countMass() {
    let total = 0;
    for (let i = 0; i < this.blocks.length; i++) if (this.blocks[i] !== BLOCK.AIR) total++;
    this.mass = total;
    return total;
  }

  // ---- generation -------------------------------------------------------

  generate() {
    const rng = new Rng(this.seed);
    const noise = makeNoise2D(rng);
    const radius = W.islandRadius;

    for (let x = MIN_X; x <= MAX_X; x++) {
      for (let z = MIN_Z; z <= MAX_Z; z++) {
        const distance = Math.hypot(x, z);
        const angle = Math.atan2(z, x);
        const edgeRadius =
          radius *
          (1 +
            0.14 * Math.sin(3 * angle + 0.7) +
            0.07 * Math.sin(5 * angle + 2.3) +
            0.05 * Math.sin(2 * angle - 1.1));
        if (distance > edgeRadius) continue;

        const edge = distance / edgeRadius;
        const roll = noise(x * 0.08 + 11.3, z * 0.08 - 4.7);
        const top = Math.round(1.5 * (1 - edge * edge * edge) + (roll - 0.5) * 2.6);
        let depth = Math.round(6.4 + (1 - edge) * 1.6 + (noise(x * 0.17 + 51, z * 0.17 + 27) - 0.5) * 3);
        depth = Math.max(W.minDepth, Math.min(W.maxDepth, depth));
        const soilDepth = noise(x * 0.31 + 7, z * 0.31 + 19) > 0.55 ? 3 : 2;

        for (let i = 0; i < depth; i++) {
          const y = top - i;
          let id;
          if (i === 0) id = BLOCK.SKY_GRASS;
          else if (i <= soilDepth) id = BLOCK.SOIL;
          else id = BLOCK.CLOUD_STONE;
          if (i === depth - 1) id = BLOCK.SKY_ROOT;
          this.set(x, y, z, id);
        }

        // Gnarled roots hang below the rim so the island reads as alive from underneath.
        if (edge > 0.55 && noise(x * 0.4 + 3, z * 0.4 + 9) > 0.42) {
          const hang = 1 + Math.floor(noise(x * 0.9 + 5, z * 0.9 + 29) * 2.4);
          const bottom = top - depth;
          for (let k = 0; k < hang; k++) this.set(x, bottom - k, z, BLOCK.SKY_ROOT);
        }


      }
    }

    this.scatterRimClouds(rng, noise);
    this.buildSkyTree(0, 0);
    this.scatterSunflowers(rng, noise);
    this.scatterDewBushes(rng, noise);
    this.placeDewCrystals(rng, noise);
    this.chooseSpawn(rng);
    this.countMass();
  }

  // Pads of cloud settle on the rim: the island's edge softens into sky instead of a cut cliff.
  scatterRimClouds(rng, noise) {
    for (let i = 0; i < 6; i++) {
      const angle = rng.float(0, Math.PI * 2);
      const distance = W.islandRadius * rng.float(0.8, 0.94);
      const cx = Math.round(Math.cos(angle) * distance);
      const cz = Math.round(Math.sin(angle) * distance);
      const base = this.surfaceY(cx, cz);
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > 2.2) continue;
          const x = cx + dx;
          const z = cz + dz;
          if (noise(x * 0.6 + 3, z * 0.6 + 7) < 0.46) continue;
          const top = this.surfaceY(x, z);
          if (top < base - 2) continue; // never drape down a cliff
          this.set(x, top + 1, z, BLOCK.CLOUD);
          if (d < 1.2 && noise(x * 0.8 + 19, z * 0.8 + 31) > 0.5) {
            this.set(x, top + 2, z, BLOCK.CLOUD);
          }
        }
      }
    }
  }

  buildSkyTree(cx, cz) {
    const { trunkHeight, canopyRadii } = W.tree;
    const base = this.surfaceY(cx, cz);
    for (let i = 1; i <= trunkHeight; i++) this.set(cx, base + i, cz, BLOCK.SKY_WOOD);

    const crown = base + trunkHeight;
    canopyRadii.forEach((radius, layer) => {
      const y = crown - 1 + layer;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          const d = Math.hypot(dx, dz);
          if (d > radius + 0.28) continue;
          if (layer > 0 && d > radius - 0.95 && hash2(cx + dx, cz + dz, 21) > 0.52) continue;
          if (dx === 0 && dz === 0 && layer <= 1) continue;
          if (this.get(cx + dx, y, cz + dz) === BLOCK.AIR) {
            this.set(cx + dx, y, cz + dz, BLOCK.LEAVES);
          }
        }
      }
    });
  }

  scatterSunflowers(rng, noise) {
    const count = W.features.sunflowers;
    for (let placed = 0, tries = 0; placed < count && tries < 200; tries++) {
      const angle = rng.float(0, Math.PI * 2);
      const distance = rng.float(5, W.islandRadius * 0.72);
      const x = Math.round(Math.cos(angle) * distance);
      const z = Math.round(Math.sin(angle) * distance);
      const y = this.surfaceY(x, z);
      if (this.get(x, y, z) !== BLOCK.SKY_GRASS) continue;
      if (this.get(x, y + 1, z) !== BLOCK.AIR) continue;
      if (noise(x * 0.7, z * 0.7) < 0.3) continue;
      this.set(x, y + 1, z, BLOCK.SUNFLOWER);
      this.features.sunflowers.push({ x, y: y + 1, z });
      placed++;
    }
  }

  scatterDewBushes(rng, noise) {
    const count = W.features.dewBushes;
    for (let placed = 0, tries = 0; placed < count && tries < 200; tries++) {
      const angle = rng.float(0, Math.PI * 2);
      const distance = rng.float(4.5, W.islandRadius * 0.7);
      const x = Math.round(Math.cos(angle) * distance);
      const z = Math.round(Math.sin(angle) * distance);
      const y = this.surfaceY(x, z);
      if (this.get(x, y, z) !== BLOCK.SKY_GRASS && this.get(x, y, z) !== BLOCK.SOIL) continue;
      if (this.get(x, y + 1, z) !== BLOCK.AIR) continue;
      if (noise(x * 0.5 + 31, z * 0.5 + 17) < 0.35) continue;
      this.set(x, y + 1, z, BLOCK.DEW_FRUIT);
      this.features.dewBushes.push({ x, y: y + 1, z });
      placed++;
    }
  }

  placeDewCrystals(rng, noise) {
    for (let placed = 0, tries = 0; placed < W.features.dewCrystals && tries < 300; tries++) {
      const angle = rng.float(0, Math.PI * 2);
      const distance = rng.float(2.5, W.islandRadius * 0.62);
      const x = Math.round(Math.cos(angle) * distance);
      const z = Math.round(Math.sin(angle) * distance);
      const top = this.surfaceY(x, z);
      const depths = [];
      for (let y = top - 3; y >= top - 6; y--) {
        if (this.get(x, y, z) === BLOCK.CLOUD_STONE) depths.push(y);
      }
      if (depths.length === 0) continue;
      if (noise(x * 0.6 + 91, z * 0.6 + 7) < 0.2) continue;
      const y = depths[rng.int(depths.length)];
      this.set(x, y, z, BLOCK.DEW_CRYSTAL);
      this.features.crystals.push({ x, y, z });
      placed++;
    }
  }

  chooseSpawn(rng) {
    const [near, far] = CONFIG.player.spawnDistance;
    for (let tries = 0; tries < 80; tries++) {
      const angle = rng.float(0, Math.PI * 2);
      const distance = rng.float(near, far);
      const x = Math.round(Math.cos(angle) * distance);
      const z = Math.round(Math.sin(angle) * distance);
      const y = this.surfaceY(x, z);
      if (this.get(x, y, z) !== BLOCK.SKY_GRASS) continue;
      if (this.get(x, y + 1, z) !== BLOCK.AIR) continue;
      if (this.get(x, y + 2, z) !== BLOCK.AIR) continue;
      this.spawn = { x: x + 0.5, y: y + 1, z: z + 0.5 };
      return;
    }
    this.spawn = { x: 0.5, y: this.surfaceY(0, 0) + 8, z: 0.5 };
  }

  // ---- meshes -----------------------------------------------------------

  buildMeshes() {
    const group = new THREE.Group();
    group.name = 'island';
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.95,
      metalness: 0,
    });
    const size = W.chunkSize;

    for (let cx = MIN_X; cx <= MAX_X; cx += size) {
      for (let cz = MIN_Z; cz <= MAX_Z; cz += size) {
        const solid = new MeshBuilder();
        const props = new MeshBuilder();
        this.buildChunk(solid, props, cx, cz, size);
        if (!solid.empty) {
          const mesh = new THREE.Mesh(solid.build(), material);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          group.add(mesh);
        }
        if (!props.empty) {
          const mesh = new THREE.Mesh(props.build(), material);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          group.add(mesh);
        }
      }
    }
    return group;
  }

  buildChunk(solid, props, startX, startZ, size) {
    for (let x = startX; x < startX + size; x++) {
      for (let z = startZ; z < startZ + size; z++) {
        for (let y = MIN_Y; y <= MAX_Y; y++) {
          const id = this.get(x, y, z);
          if (id === BLOCK.AIR) continue;
          if (isProp(id)) {
            this.addProp(props, id, x, y, z);
            continue;
          }
          this.addBlockFaces(solid, id, x, y, z);
          if (id === BLOCK.SKY_GRASS && this.get(x, y + 1, z) === BLOCK.AIR) {
            this.addGrassTuft(props, x, y, z);
          }
        }
      }
    }
  }

  addBlockFaces(builder, id, x, y, z) {
    for (let f = 0; f < FACES.length; f++) {
      const face = FACES[f];
      const [nx, ny, nz] = face.n;
      if (isSolidId(this.get(x + nx, y + ny, z + nz))) continue;
      // Cloud is self-lit-ish: its vertex colour is pushed past white so it stays soft at dusk.
      const color = id === BLOCK.CLOUD
        ? new THREE.Color(f === 0 ? 1.5 : f === 1 ? 0.86 : 1.24, f === 0 ? 1.55 : f === 1 ? 0.9 : 1.29, f === 0 ? 1.62 : f === 1 ? 0.96 : 1.36)
        : faceColor(id, f, x, y, z, this.seed);
      const [a, b, c, d] = face.q.map(([ox, oy, oz]) => [x + ox, y + oy, z + oz]);
      builder.quad(a, b, c, d, nx, ny, nz, color);
    }
  }

  addProp(builder, id, x, y, z) {
    const seed = this.seed;
    const jitterX = (hash2(x, z, seed + 3) - 0.5) * 0.24;
    const jitterZ = (hash2(z, x, seed + 9) - 0.5) * 0.24;
    const cx = x + 0.5 + jitterX;
    const cz = z + 0.5 + jitterZ;
    const stem = new THREE.Color(0x58a83a);
    const leaf = new THREE.Color(0x74c94a);

    if (id === BLOCK.SUNFLOWER) {
      const height = 1.3 + hash2(x, z, seed + 11) * 0.3;
      builder.box(cx, y + height * 0.5, cz, 0.14, height, 0.14, stem);
      const headY = y + height;
      builder.box(cx, headY, cz, 0.4, 0.34, 0.4, new THREE.Color(0xffd85c));
      builder.box(cx, headY + 0.16, cz, 0.44, 0.1, 0.44, new THREE.Color(0xffc32e));
      builder.box(cx, headY + 0.24, cz, 0.18, 0.08, 0.18, new THREE.Color(0x9a6420));
      builder.box(cx + 0.26, y + height * 0.66, cz, 0.34, 0.07, 0.18, leaf);
      builder.box(cx - 0.22, y + height * 0.46, cz - 0.05, 0.26, 0.07, 0.16, leaf);
      return;
    }

    if (id === BLOCK.DEW_FRUIT) {
      builder.box(cx, y + 0.32, cz, 0.78, 0.6, 0.78, new THREE.Color(0x63bd3d));
      builder.box(cx + 0.06, y + 0.6, cz - 0.06, 0.52, 0.34, 0.5, new THREE.Color(0x82d453));
      const dew = new THREE.Color(0xa9f4ff);
      const spots = [
        [0.34, 0.42, 0.16], [-0.32, 0.3, 0.22], [0.04, 0.42, -0.34], [-0.1, 0.5, 0.36],
      ];
      for (const [dx, dy, dz] of spots) {
        builder.box(cx + dx, y + dy, cz + dz, 0.2, 0.2, 0.2, dew);
      }
    }
  }

  addGrassTuft(builder, x, y, z) {
    const seed = this.seed;
    const r = hash2(x, z, seed + 41);
    if (r > 0.22) return;
    const cx = x + 0.5 + (hash2(x, z, seed + 5) - 0.5) * 0.6;
    const cz = z + 0.5 + (hash2(z, x, seed + 17) - 0.5) * 0.6;
    const blades = 2 + Math.floor(r * 8);
    for (let i = 0; i < blades; i++) {
      const h = 0.16 + hash2(x + i, z - i, seed + 23) * 0.22;
      const ox = (hash2(x + i * 3, z, seed + 2) - 0.5) * 0.4;
      const oz = (hash2(z + i * 3, x, seed + 8) - 0.5) * 0.4;
      const green = new THREE.Color(0x76c94a).lerp(new THREE.Color(0xa8e86e), hash2(x, z + i, seed) * 0.85);
      builder.box(cx + ox, y + h * 0.5, cz + oz, 0.06, h, 0.06, green);
    }
  }
}
