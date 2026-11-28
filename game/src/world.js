// The floating sky-garden: island generation, the block store, mass counting and voxel rays.
import { CONFIG } from './config.js';
import { RNG, makeNoise2D } from './random.js';
import { BlockKind, blockInfo, isSolidKind } from './blocks.js';

const keyOf = (x, y, z) => `${x},${y},${z}`;
const columnKey = (x, z) => `${x},${z}`;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.blocks = new Map();
    this.mass = 0;
    this.heightMap = new Map();
    this.columns = new Map();
    this.dirtyChunks = new Set();
    this.rng = new RNG(this.seed ^ 0x5f3759df);
    this.noise = makeNoise2D(this.seed);
    this.rimPhases = [
      this.rng.float(0, Math.PI * 2),
      this.rng.float(0, Math.PI * 2),
      this.rng.float(0, Math.PI * 2),
    ];
    this.tree = null;
    this.spawn = { x: 2.5, y: 24, z: 2.5 };
    this.generateIsland();
  }

  // The rim radius as a function of the angle: three harmonics plus noise, so the edge
  // reads as grown rather than cut.
  rimRadiusAt(theta) {
    const [a, b, c] = this.rimPhases;
    const [w1, w2, w3] = CONFIG.world.rimWobble;
    const wobble =
      w1 * Math.sin(3 * theta + a) +
      w2 * Math.sin(5 * theta + b) +
      w3 * Math.sin(8 * theta + c);
    const organic = (this.noise(Math.cos(theta) * 2.2 + 8.4, Math.sin(theta) * 2.2 - 3.1) - 0.5) * 2.6;
    return CONFIG.world.rimRadius + wobble + organic;
  }

  generateIsland() {
    const cfg = CONFIG.world;
    const surfaceSeeds = [];

    for (let z = -cfg.extent; z <= cfg.extent; z++) {
      for (let x = -cfg.extent; x <= cfg.extent; x++) {
        const distance = Math.hypot(x, z);
        const theta = Math.atan2(z, x);
        const rim = this.rimRadiusAt(theta);
        const t = distance / rim;
        if (t > 1) continue;

        const surfaceNoise = this.noise(x * 0.14 + 11.3, z * 0.14 - 7.7);
        const dome = cfg.dome * (1 - t * t);
        const top = cfg.baseY + Math.round(dome) + Math.round((surfaceNoise - 0.5) * cfg.surfaceNoise * 2);

        const depthNoise = this.noise(x * 0.23 - 31.1, z * 0.23 + 19.4);
        let depth = Math.round(3 + 6.2 * Math.pow(1 - t, 1.3) + (depthNoise - 0.5) * 2.4);
        depth = clamp(depth, cfg.minDepth, cfg.maxDepth);
        if (t > 0.9) depth = Math.min(depth, 3);

        const bottom = top - depth + 1;
        const soilNoise = this.noise(x * 0.37 + 51.2, z * 0.37 - 13.6);
        const soilDepth = Math.round(cfg.soilMin + soilNoise * (cfg.soilMax - cfg.soilMin));

        for (let y = top; y >= bottom; y--) {
          let kind;
          if (y === top) {
            kind = BlockKind.SKY_GRASS;
          } else if (y === bottom && depth >= 3) {
            kind = BlockKind.SKY_ROOT;
          } else if (y > top - 1 - soilDepth) {
            kind = BlockKind.SOIL;
          } else {
            kind = BlockKind.CLOUD_STONE;
          }
          this.placeRaw(x, y, z, kind);
        }

        this.heightMap.set(columnKey(x, z), top);
        this.columns.set(columnKey(x, z), { x, z, top, bottom, depth, t });
        if (t < 0.86) surfaceSeeds.push({ x, z, top, bottom, depth, t });
      }
    }

    this.growSkyTree();
    this.scatterSunflowers(surfaceSeeds);
    this.scatterDewBushes(surfaceSeeds);
    this.hideDewCrystals(surfaceSeeds);
    this.dropCloudPatches(surfaceSeeds);
    this.placeSpawn();
  }

  placeRaw(x, y, z, kind) {
    this.blocks.set(keyOf(x, y, z), kind);
    this.mass += 1;
  }

  growSkyTree() {
    const ground = this.heightMap.get(columnKey(0, 0)) ?? CONFIG.world.baseY;
    const base = ground + 1;
    this.setBlock(0, base, 0, BlockKind.SKY_WOOD);
    this.setBlock(0, base + 1, 0, BlockKind.SKY_WOOD);
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      this.setBlock(dx, base + 2, dz, BlockKind.LEAVES);
    }
    this.tree = { x: 0, z: 0, base, stage: 1 };
  }

  freeColumns(seeds, minT, maxT, count) {
    const rng = this.rng;
    const candidates = seeds.filter((column) => {
      if (column.t < minT || column.t > maxT) return false;
      const fromCentre = Math.hypot(column.x, column.z);
      return fromCentre > 4 && !this.getBlock(column.x, column.top + 1, column.z);
    });
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    return candidates.slice(0, count);
  }

  scatterSunflowers(seeds) {
    for (const column of this.freeColumns(seeds, 0.15, 0.72, CONFIG.world.features.sunflowers)) {
      this.setBlock(column.x, column.top + 1, column.z, BlockKind.SUNFLOWER);
    }
  }

  scatterDewBushes(seeds) {
    for (const column of this.freeColumns(seeds, 0.2, 0.78, CONFIG.world.features.dewBushes)) {
      this.setBlock(column.x, column.top + 1, column.z, BlockKind.DEW_FRUIT);
    }
  }

  hideDewCrystals(seeds) {
    const deep = seeds.filter((column) => column.t < 0.55 && column.depth >= 6);
    const rng = this.rng;
    for (let i = deep.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [deep[i], deep[j]] = [deep[j], deep[i]];
    }
    let placed = 0;
    for (const column of deep) {
      if (placed >= CONFIG.world.features.dewCrystals) break;
      const y = column.bottom + 2;
      if (this.getBlock(column.x, y, column.z) === BlockKind.CLOUD_STONE) {
        this.setBlock(column.x, y, column.z, BlockKind.DEW_CRYSTAL);
        placed += 1;
      }
    }
  }

  dropCloudPatches(seeds) {
    const rng = this.rng;
    const rim = seeds.filter((column) => column.t > 0.84);
    for (let i = rim.length - 1; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      [rim[i], rim[j]] = [rim[j], rim[i]];
    }
    let patches = 0;
    for (const column of rim) {
      if (patches >= CONFIG.world.features.cloudPatches) break;
      if (this.getBlock(column.x, column.top + 1, column.z)) continue;
      const puffs = rng.int(4, 7);
      this.setBlock(column.x, column.top + 1, column.z, BlockKind.CLOUD);
      for (let i = 0; i < puffs; i++) {
        const nx = column.x + rng.int(-2, 2);
        const nz = column.z + rng.int(-2, 2);
        const neighbour = this.columns.get(columnKey(nx, nz));
        if (!neighbour) continue;
        const ny = neighbour.top + 1;
        if (!this.getBlock(nx, ny, nz)) this.setBlock(nx, ny, nz, BlockKind.CLOUD);
      }
      patches += 1;
    }
  }

  placeSpawn() {
    const [sx, sz] = CONFIG.player.spawnXZ;
    const ground = this.groundHeightAt(sx, sz);
    const fallback = this.heightMap.get(columnKey(0, 0)) ?? CONFIG.world.baseY;
    this.spawn = { x: sx + 0.5, y: (ground ?? fallback + 1) + 0.02, z: sz + 0.5 };
  }

  getBlock(x, y, z) {
    return this.blocks.get(keyOf(x, y, z)) ?? 0;
  }

  hasBlock(x, y, z) {
    return this.blocks.has(keyOf(x, y, z));
  }

  isSolid(x, y, z) {
    return isSolidKind(this.getBlock(x, y, z));
  }

  // Scans down a column for the first solid block; returns the y the player stands on.
  groundHeightAt(x, z) {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    for (let y = CONFIG.world.maxY; y >= CONFIG.world.minY; y--) {
      if (this.isSolid(bx, y, bz)) return y + 1;
    }
    return null;
  }

  refreshHeight(x, z) {
    const top = this.groundHeightAt(x, z);
    if (top === null) this.heightMap.delete(columnKey(x, z));
    else this.heightMap.set(columnKey(x, z), top - 1);
  }

  markChunk(x, z) {
    const size = CONFIG.world.chunkSize;
    this.dirtyChunks.add(`${Math.floor(x / size)},${Math.floor(z / size)}`);
  }

  setBlock(x, y, z, kind) {
    if (!blockInfo(kind)) return false;
    const key = keyOf(x, y, z);
    const previous = this.blocks.get(key);
    if (previous === kind) return false;
    this.blocks.set(key, kind);
    if (!previous) this.mass += 1;
    this.refreshHeight(x, z);
    this.markChunk(x, z);
    return true;
  }

  removeBlock(x, y, z) {
    const key = keyOf(x, y, z);
    if (!this.blocks.has(key)) return false;
    this.blocks.delete(key);
    this.mass -= 1;
    this.refreshHeight(x, z);
    this.markChunk(x, z);
    return true;
  }

  forEachBlock(callback) {
    for (const [key, kind] of this.blocks) {
      const [x, y, z] = key.split(',').map(Number);
      callback(x, y, z, kind);
    }
  }

  // Amanatides–Woo voxel traversal, so the aimed block is always the one the crosshair is on.
  raycast(origin, direction, maxDistance = 6) {
    const length = Math.hypot(direction.x, direction.y, direction.z) || 1;
    const dx = direction.x / length;
    const dy = direction.y / length;
    const dz = direction.z / length;

    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
    const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

    const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
    const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
    const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);

    let maxX = stepX === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * deltaX;
    let maxY = stepY === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * deltaY;
    let maxZ = stepZ === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * deltaZ;

    let normal = { x: 0, y: 0, z: 0 };
    if (this.isSolid(x, y, z)) return { x, y, z, normal, distance: 0 };

    for (let i = 0; i < 256; i++) {
      let distance;
      if (maxX < maxY && maxX < maxZ) {
        x += stepX;
        distance = maxX;
        maxX += deltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (maxY < maxZ) {
        y += stepY;
        distance = maxY;
        maxY += deltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ;
        distance = maxZ;
        maxZ += deltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
      if (distance > maxDistance) break;
      if (this.isSolid(x, y, z)) return { x, y, z, normal, distance };
    }
    return null;
  }
}
