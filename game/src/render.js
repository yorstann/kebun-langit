// The three.js scene: sky and day cycle, sun and moon, drifting clouds, lighting, fog,
// and one merged, face-culled mesh per chunk of the island.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { BLOCKS, DECOR_KINDS, BlockKind } from './blocks.js';
import { hash3 } from './random.js';

const FACES = [
  { dir: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], shade: 0.9 },
  { dir: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], shade: 0.78 },
  { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1.0 },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.52 },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.94 },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.72 },
];

const SKY_VERTEX = `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = `
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  uniform vec3 bottomColor;
  uniform vec3 sunColor;
  uniform vec3 sunDirection;
  varying vec3 vDirection;
  void main() {
    vec3 dir = normalize(vDirection);
    float height = dir.y;
    vec3 color = mix(horizonColor, topColor, smoothstep(0.0, 0.6, height));
    color = mix(bottomColor, color, smoothstep(-0.4, 0.02, height));
    float sun = max(dot(dir, normalize(sunDirection)), 0.0);
    color += sunColor * pow(sun, 32.0) * 0.6;
    color += sunColor * pow(sun, 5.0) * 0.12;
    gl_FragColor = vec4(color, 1.0);
  }
`;

// Saplings borrow the palette of the form they will become, so the player can read what
// is growing before it matures.
const PLANT_LOOKS = {
  flowers: { stem: 0x4c9a2a, leaf: 0x6abe30, bud: 0xf7c744 },
  tree: { stem: 0x8a5a2b, leaf: 0x6abe30, bud: 0x4c9a2a },
  bush: { stem: 0x4c9a2a, leaf: 0x5aa82c, bud: 0x7fe7ff },
};

// Crack progress: one deterministic branching pattern, revealed a segment at a time and
// stamped onto all six faces of the aimed block.
const CRACK_LINES = (() => {
  let state = 0x2f6e2b1d;
  const rnd = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const segments = [];
  const walk = (x, y, angle, steps) => {
    for (let i = 0; i < steps; i++) {
      const length = 0.07 + rnd() * 0.1;
      const nx = Math.min(0.94, Math.max(0.06, x + Math.cos(angle) * length));
      const ny = Math.min(0.94, Math.max(0.06, y + Math.sin(angle) * length));
      segments.push([x, y, nx, ny]);
      x = nx;
      y = ny;
      angle += (rnd() - 0.5) * 0.9;
    }
  };
  walk(0.5, 0.5, rnd() * Math.PI * 2, 11);
  walk(0.5, 0.5, rnd() * Math.PI * 2, 8);
  walk(0.5, 0.5, rnd() * Math.PI * 2, 6);
  return segments;
})();

const CRACK_FACES = [
  { axis: 'x', sign: 1 },
  { axis: 'x', sign: -1 },
  { axis: 'y', sign: 1 },
  { axis: 'y', sign: -1 },
  { axis: 'z', sign: 1 },
  { axis: 'z', sign: -1 },
];

function crackPoint(face, u, v, out) {
  const e = 0.004;
  if (face.axis === 'x') {
    out[0] = face.sign > 0 ? 1 + e : -e;
    out[1] = v;
    out[2] = u;
  } else if (face.axis === 'y') {
    out[0] = u;
    out[1] = face.sign > 0 ? 1 + e : -e;
    out[2] = v;
  } else {
    out[0] = u;
    out[1] = v;
    out[2] = face.sign > 0 ? 1 + e : -e;
  }
}

const COLORS = {
  nightTop: new THREE.Color(0x07102a),
  dayTop: new THREE.Color(0x5ab6ef),
  goldenTop: new THREE.Color(0x86c4f0),
  nightHorizon: new THREE.Color(0x18264c),
  dayHorizon: new THREE.Color(0xcfeaff),
  goldenHorizon: new THREE.Color(0xffe0aa),
  nightBottom: new THREE.Color(0x0a1532),
  dayBottom: new THREE.Color(0x9fcbe6),
  goldenBottom: new THREE.Color(0xffd08a),
  sunLow: new THREE.Color(0xffb070),
  sunHigh: new THREE.Color(0xfff6e0),
  sunDisc: new THREE.Color(0xfff4cf),
  moon: new THREE.Color(0xe6f1ff),
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (edge0, edge1, value) => {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

class GeometryBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
  }

  vertex(px, py, pz, nx, ny, nz, color, shade) {
    this.positions.push(px, py, pz);
    this.normals.push(nx, ny, nz);
    this.colors.push(color.r * shade, color.g * shade, color.b * shade);
  }

  quad(corners, normal, color, shade) {
    const [a, b, c, d] = corners;
    this.vertex(a[0], a[1], a[2], normal[0], normal[1], normal[2], color, shade);
    this.vertex(b[0], b[1], b[2], normal[0], normal[1], normal[2], color, shade);
    this.vertex(c[0], c[1], c[2], normal[0], normal[1], normal[2], color, shade);
    this.vertex(a[0], a[1], a[2], normal[0], normal[1], normal[2], color, shade);
    this.vertex(c[0], c[1], c[2], normal[0], normal[1], normal[2], color, shade);
    this.vertex(d[0], d[1], d[2], normal[0], normal[1], normal[2], color, shade);
  }

  cube(x, y, z, color, shadeBias = 1) {
    for (const face of FACES) {
      const corners = face.corners.map(([cx, cy, cz]) => [x + cx, y + cy, z + cz]);
      this.quad(corners, face.dir, color, face.shade * shadeBias);
    }
  }

  box(cx, cy, cz, sx, sy, sz, color, shadeBias = 1) {
    for (const face of FACES) {
      const corners = face.corners.map(([cx2, cy2, cz2]) => [
        cx + (cx2 - 0.5) * sx,
        cy + (cy2 - 0.5) * sy,
        cz + (cz2 - 0.5) * sz,
      ]);
      this.quad(corners, face.dir, color, face.shade * shadeBias);
    }
  }

  geometry(source, matrix, color, shadeBias = 1) {
    const geometry = source.index ? source.toNonIndexed() : source;
    const positions = geometry.attributes.position;
    const normals = geometry.attributes.normal;
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const point = new THREE.Vector3();
    const normal = new THREE.Vector3();
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(matrix);
      normal.fromBufferAttribute(normals, i).applyMatrix3(normalMatrix).normalize();
      const shade = normal.y > 0.55 ? 1.0 : normal.y < -0.55 ? 0.55 : 0.82;
      this.vertex(point.x, point.y, point.z, normal.x, normal.y, normal.z, color, shade * shadeBias);
    }
  }

  toGeometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export class GameRenderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.world = world;
    this.time = 0;
    this.dayAngleStart = CONFIG.sky.startAngle;
    this.clouds = [];
    // Scratch objects for the per-frame day cycle: the sky is recoloured every frame, and
    // allocating fresh colours and vectors there was pure garbage for the collector.
    this.sunVector = new THREE.Vector3();
    this.lightOffset = new THREE.Vector3(0, 12, 0);
    this.topColor = new THREE.Color();
    this.horizonColor = new THREE.Color();
    this.bottomColor = new THREE.Color();

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(COLORS.dayHorizon, CONFIG.sky.fogNear, CONFIG.sky.fogFar);

    this.camera = new THREE.PerspectiveCamera(
      CONFIG.player.fov,
      window.innerWidth / window.innerHeight,
      0.08,
      1400,
    );

    this.sharedChunkMaterial = new THREE.MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
    });

    this.unitOctahedron = new THREE.OctahedronGeometry(0.5, 0);
    this.chunkMeshes = new Map();
    this.plantMeshes = new Map();
    this.plantGroup = new THREE.Group();
    this.plantMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.scene.add(this.plantGroup);
    this.crackCache = new Map();
    this.sparkles = [];

    this.buildSky();
    this.buildLights();
    this.buildClouds();
    this.buildStars();
    this.buildIsland();

    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.005, 1.005, 1.005)),
      new THREE.LineBasicMaterial({ color: 0xfff8dc, transparent: true, opacity: 0.9 }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    this.crack = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x101a20, transparent: true, opacity: 0.8 }),
    );
    this.crack.visible = false;
    this.crack.frustumCulled = false;
    this.scene.add(this.crack);

    this.buildSparkles();
    this.updateDayCycle(0);
  }

  buildSky() {
    this.skyUniforms = {
      topColor: { value: COLORS.dayTop.clone() },
      horizonColor: { value: COLORS.dayHorizon.clone() },
      bottomColor: { value: COLORS.dayBottom.clone() },
      sunColor: { value: COLORS.sunDisc.clone() },
      sunDirection: { value: new THREE.Vector3(1, 0.3, 0) },
    };
    const skyMaterial = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(620, 32, 20), skyMaterial);
    this.skyDome.renderOrder = -10;
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({ color: COLORS.sunDisc, fog: false, transparent: true, depthWrite: false }),
    );
    this.sunDisc.scale.setScalar(26);
    this.sunDisc.renderOrder = -9;
    this.scene.add(this.sunDisc);

    this.moonDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1, 24),
      new THREE.MeshBasicMaterial({ color: COLORS.moon, fog: false, transparent: true, depthWrite: false }),
    );
    this.moonDisc.scale.setScalar(14);
    this.moonDisc.renderOrder = -9;
    this.scene.add(this.moonDisc);
  }

  buildLights() {
    this.sunLight = new THREE.DirectionalLight(COLORS.sunHigh, 1.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(CONFIG.render.shadowMapSize, CONFIG.render.shadowMapSize);
    const extent = CONFIG.render.shadowExtent;
    this.sunLight.shadow.camera.left = -extent;
    this.sunLight.shadow.camera.right = extent;
    this.sunLight.shadow.camera.top = extent;
    this.sunLight.shadow.camera.bottom = -extent;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.035;
    this.sunLight.target.position.set(0, 10, 0);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.moonLight = new THREE.DirectionalLight(0x9fc4ff, 0);
    this.moonLight.position.set(-60, 80, -40);
    this.scene.add(this.moonLight);

    this.ambient = new THREE.HemisphereLight(COLORS.dayHorizon, 0x586b44, 0.55);
    this.scene.add(this.ambient);
  }

  buildStars() {
    const count = CONFIG.sky.starCount;
    const positions = new Float32Array(count * 3);
    let state = this.world.seed ^ 0x1f123bb5;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      const theta = random() * Math.PI * 2;
      const phi = Math.acos(2 * random() - 1);
      const radius = 500;
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
      positions[i * 3 + 1] = Math.cos(phi) * radius;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.starMaterial = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 2.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(geometry, this.starMaterial);
    this.stars.renderOrder = -9;
    this.scene.add(this.stars);
  }

  buildClouds() {
    const puffGeometry = new THREE.SphereGeometry(1, 7, 5);
    const material = new THREE.MeshLambertMaterial({
      color: 0xf7fcff,
      flatShading: true,
      transparent: true,
      opacity: 0.94,
    });
    const rng = this.world.rng;
    for (let i = 0; i < CONFIG.sky.cloudCount; i++) {
      const cluster = new THREE.Group();
      const puffs = rng.int(4, 7);
      for (let p = 0; p < puffs; p++) {
        const puff = new THREE.Mesh(puffGeometry, material);
        puff.position.set(rng.float(-1, 1) * 5, rng.float(-0.4, 0.5) * 2.4, rng.float(-1, 1) * 4.5);
        puff.scale.set(rng.float(3, 7), rng.float(1.2, 2.2), rng.float(3, 6));
        cluster.add(puff);
      }
      const angle = rng.float(0, Math.PI * 2);
      const radius = rng.float(38, 190);
      cluster.position.set(Math.cos(angle) * radius, rng.float(-30, -7), Math.sin(angle) * radius);
      cluster.userData.speed = rng.float(0.7, 1.8);
      cluster.userData.bob = rng.float(0, Math.PI * 2);
      cluster.userData.baseY = cluster.position.y;
      cluster.renderOrder = 1;
      this.scene.add(cluster);
      this.clouds.push(cluster);
    }
  }

  buildIsland() {
    const size = CONFIG.world.chunkSize;
    const occupied = new Set();
    this.world.forEachBlock((x, y, z) => {
      occupied.add(`${Math.floor(x / size)},${Math.floor(z / size)}`);
    });
    for (const key of occupied) {
      const [cx, cz] = key.split(',').map(Number);
      this.buildChunk(cx, cz);
    }
  }

  buildChunk(cx, cz) {
    const size = CONFIG.world.chunkSize;
    const builder = new GeometryBuilder();
    const world = this.world;
    const tint = new THREE.Color();

    world.forEachBlock((x, y, z, kind) => {
      if (Math.floor(x / size) !== cx || Math.floor(z / size) !== cz) return;

      if (kind === BlockKind.SUNFLOWER) {
        this.buildSunflower(builder, x, y, z, tint);
        return;
      }
      if (kind === BlockKind.DEW_FRUIT) {
        this.buildDewBush(builder, x, y, z, tint);
        return;
      }
      if (kind === BlockKind.DEW_CRYSTAL) {
        this.buildDewCrystal(builder, x, y, z, tint);
        return;
      }

      const info = BLOCKS[kind];
      if (!info) return;
      const jitter = 0.94 + hash3(x, y, z) * 0.12;
      tint.setHex(info.color).multiplyScalar(jitter);

      for (let f = 0; f < FACES.length; f++) {
        const face = FACES[f];
        const neighbour = world.getBlock(x + face.dir[0], y + face.dir[1], z + face.dir[2]);
        if (neighbour && !DECOR_KINDS.has(neighbour)) continue;
        const corners = face.corners.map(([ox, oy, oz]) => [x + ox, y + oy, z + oz]);
        builder.quad(corners, face.dir, tint, face.shade);
      }
    });

    const key = `${cx},${cz}`;
    if (builder.positions.length === 0) {
      // A fully mined-out chunk must lose its mesh, or it keeps drawing the old island.
      const stale = this.chunkMeshes.get(key);
      if (stale) {
        this.scene.remove(stale);
        stale.geometry.dispose();
        this.chunkMeshes.delete(key);
      }
      return;
    }

    const geometry = builder.toGeometry();
    const existing = this.chunkMeshes.get(key);
    if (existing) {
      existing.geometry.dispose();
      existing.geometry = geometry;
      return;
    }
    const mesh = new THREE.Mesh(geometry, this.sharedChunkMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.chunkMeshes.set(key, mesh);
  }

  buildSunflower(builder, x, y, z, tint) {
    const cx = x + 0.5;
    const cz = z + 0.5;
    const stem = tint.setHex(0x4c9a2a);
    const leaf = tint.setHex(0x65b833);
    builder.box(cx, y + 0.8, cz, 0.14, 1.5, 0.14, stem);
    builder.box(cx + 0.16, y + 0.85, cz, 0.3, 0.08, 0.22, leaf);
    builder.box(cx - 0.16, y + 1.05, cz, 0.26, 0.08, 0.2, leaf);

    const headY = y + 1.62;
    const petal = tint.setHex(0xf7c744);
    const heart = tint.setHex(0x8a5a1f);
    const sway = (hash3(x, y, z) - 0.5) * 0.25;
    builder.box(cx + sway, headY, cz + 0.02, 0.34, 0.34, 0.14, heart);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      builder.box(
        cx + sway + Math.cos(angle) * 0.3,
        headY + Math.sin(angle) * 0.3,
        cz + 0.02,
        0.22,
        0.22,
        0.1,
        petal,
        0.9 + (i % 2) * 0.12,
      );
    }
  }

  buildDewBush(builder, x, y, z, tint) {
    const cx = x + 0.5;
    const cz = z + 0.5;
    const leafDark = tint.setHex(0x3f8a25);
    const leafLight = tint.setHex(0x6abe30);
    const fruit = tint.setHex(0x7fe7ff);

    const clumps = [
      [0, 0.28, 0, 0.78, 0.55, 0.78, leafDark],
      [0.22, 0.62, 0.12, 0.5, 0.45, 0.5, leafLight],
      [-0.24, 0.7, -0.1, 0.46, 0.4, 0.46, leafDark],
      [0.05, 0.95, -0.05, 0.42, 0.36, 0.42, leafLight],
    ];
    for (const [ox, oy, oz, sx, sy, sz, color] of clumps) {
      builder.box(cx + ox, y + oy, cz + oz, sx, sy, sz, color);
    }
    builder.box(cx, y + 1.12, cz, 0.24, 0.24, 0.24, fruit);
    builder.box(cx + 0.3, y + 0.55, cz + 0.18, 0.19, 0.19, 0.19, fruit);
    builder.box(cx - 0.26, y + 0.42, cz + 0.24, 0.17, 0.17, 0.17, fruit);
  }

  buildDewCrystal(builder, x, y, z, tint) {
    const cx = x + 0.5;
    const cz = z + 0.5;
    const crystal = tint.setHex(0x9df1ff);
    const core = tint.setHex(0x5fd4f0);
    const shards = [
      [0, 0.55, 0, 0.72, 1.25, 0.72, crystal],
      [0.42, 0.36, -0.18, 0.42, 0.78, 0.42, core],
      [-0.36, 0.3, 0.3, 0.36, 0.66, 0.36, crystal],
      [0.1, 0.24, 0.4, 0.28, 0.5, 0.28, core],
    ];
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (const [ox, oy, oz, sx, sy, sz, color] of shards) {
      position.set(cx + ox, y + oy, cz + oz);
      scale.set(sx, sy, sz);
      quaternion.setFromEuler(new THREE.Euler(0, (ox + oz) * 0.8, 0));
      matrix.compose(position, quaternion, scale);
      builder.geometry(this.unitOctahedron, matrix, color, 1.05);
    }
  }

  setHighlight(hit) {
    if (!hit) {
      this.highlight.visible = false;
      return;
    }
    const { x, y, z } = this.highlight.position;
    if (!this.highlight.visible || x !== hit.x + 0.5 || y !== hit.y + 0.5 || z !== hit.z + 0.5) {
      this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      this.highlight.visible = true;
    }
  }

  // ---------- crack stages ----------

  crackGeometry(stage) {
    const cached = this.crackCache.get(stage);
    if (cached) return cached;
    const total = CRACK_LINES.length;
    const shown = Math.max(1, Math.ceil((total * stage) / CONFIG.mining.crackStages));
    const inset = 0.06;
    const span = 1 - inset * 2;
    const positions = [];
    const a = [0, 0, 0];
    const b = [0, 0, 0];
    for (let i = 0; i < shown; i++) {
      const [x1, y1, x2, y2] = CRACK_LINES[i];
      const u1 = inset + x1 * span;
      const v1 = inset + y1 * span;
      const u2 = inset + x2 * span;
      const v2 = inset + y2 * span;
      for (const face of CRACK_FACES) {
        crackPoint(face, u1, v1, a);
        crackPoint(face, u2, v2, b);
        positions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.crackCache.set(stage, geometry);
    return geometry;
  }

  setCrack(hit, stage) {
    if (!hit || stage <= 0) {
      this.crack.visible = false;
      return;
    }
    const geometry = this.crackGeometry(stage);
    if (this.crack.geometry !== geometry) this.crack.geometry = geometry;
    this.crack.position.set(hit.x, hit.y, hit.z);
    this.crack.visible = true;
  }

  // ---------- planted saplings ----------

  // Built local to the plant's base so the whole thing can sway from its stem.
  buildPlantGeometry(plant) {
    const looks = PLANT_LOOKS[plant.form] ?? PLANT_LOOKS.flowers;
    const stage = Math.min(plant.stage, 2);
    const heights = [0.5, 0.86, 1.26];
    const widths = [0.09, 0.13, 0.17];
    const color = new THREE.Color();
    const builder = new GeometryBuilder();

    const height = heights[stage];
    const width = widths[stage];
    color.setHex(looks.stem);
    builder.box(0, height / 2, 0, width, height, width, color);

    const leafY = [0.26, 0.46, 0.6][stage];
    const leafSize = [0.22, 0.32, 0.46][stage];
    color.setHex(looks.leaf);
    builder.box(leafSize * 0.75, leafY, 0, leafSize * 1.5, 0.06, leafSize * 0.7, color);
    builder.box(-leafSize * 0.75, leafY + 0.16, 0, leafSize * 1.5, 0.06, leafSize * 0.7, color);
    if (stage >= 1) {
      builder.box(0, leafY + 0.26, leafSize * 0.75, leafSize * 1.1, 0.06, leafSize * 1.3, color);
    }
    if (stage >= 2) {
      builder.box(0, leafY + 0.46, -leafSize * 0.75, leafSize * 1.1, 0.06, leafSize * 1.3, color);
    }
    if (stage >= 1) {
      color.setHex(looks.bud);
      const bud = stage === 1 ? 0.16 : 0.28;
      builder.box(0, height + bud * 0.35, 0, bud, bud, bud, color);
    }
    return builder.toGeometry();
  }

  updatePlant(plant) {
    const geometry = this.buildPlantGeometry(plant);
    let mesh = this.plantMeshes.get(plant.id);
    if (mesh) {
      mesh.geometry.dispose();
      mesh.geometry = geometry;
    } else {
      mesh = new THREE.Mesh(geometry, this.plantMaterial);
      mesh.castShadow = true;
      this.plantGroup.add(mesh);
      this.plantMeshes.set(plant.id, mesh);
    }
    mesh.position.set(plant.x + 0.5, plant.y, plant.z + 0.5);
    mesh.userData.sway = plant.sway ?? 0;
  }

  removePlant(plant) {
    const mesh = this.plantMeshes.get(plant.id);
    if (!mesh) return;
    this.plantGroup.remove(mesh);
    mesh.geometry.dispose();
    this.plantMeshes.delete(plant.id);
  }

  // ---------- sparkles ----------

  // A soft round glow drawn into a canvas, so sparkles read as light instead of squares.
  buildSparkleTexture() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
    gradient.addColorStop(0.35, 'rgba(255, 245, 196, 0.85)');
    gradient.addColorStop(1, 'rgba(255, 238, 168, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(canvas);
  }

  buildSparkles() {
    const count = CONFIG.render.sparkleCount;
    this.sparkPositions = new Float32Array(count * 3);
    this.sparkGeometry = new THREE.BufferGeometry();
    this.sparkGeometry.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkGeometry.setDrawRange(0, 0);
    this.sparkMaterial = new THREE.PointsMaterial({
      color: 0xfff3b8,
      size: 0.24,
      map: this.buildSparkleTexture(),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeometry, this.sparkMaterial);
    this.sparkPoints.frustumCulled = false;
    this.scene.add(this.sparkPoints);
  }

  spawnSparkles(x, y, z, count = 10, spread = 0.5) {
    const limit = CONFIG.render.sparkleCount;
    for (let i = 0; i < count; i++) {
      if (this.sparkles.length >= limit) return;
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.4 + Math.random() * 1.1;
      this.sparkles.push({
        x: x + (Math.random() - 0.5) * spread,
        y: y + (Math.random() - 0.5) * spread * 0.6,
        z: z + (Math.random() - 0.5) * spread,
        vx: Math.cos(angle) * speed * 0.45,
        vy: 0.6 + Math.random() * 1.5,
        vz: Math.sin(angle) * speed * 0.45,
        life: 0.45 + Math.random() * 0.5,
      });
    }
  }

  updateSparkles(dt) {
    if (this.sparkles.length > 0) {
      const alive = [];
      for (const spark of this.sparkles) {
        spark.life -= dt;
        if (spark.life <= 0) continue;
        spark.vy -= 2.4 * dt;
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        spark.z += spark.vz * dt;
        alive.push(spark);
      }
      this.sparkles = alive;
    }

    const positions = this.sparkPositions;
    let count = 0;
    for (const spark of this.sparkles) {
      positions[count * 3] = spark.x;
      positions[count * 3 + 1] = spark.y;
      positions[count * 3 + 2] = spark.z;
      count += 1;
    }
    this.sparkGeometry.setDrawRange(0, count);
    if (count > 0) this.sparkGeometry.attributes.position.needsUpdate = true;
    this.sparkPoints.visible = count > 0;
  }

  refreshDirtyChunks() {
    if (this.world.dirtyChunks.size === 0) return;
    for (const key of this.world.dirtyChunks) {
      const [cx, cz] = key.split(',').map(Number);
      this.buildChunk(cx, cz);
    }
    this.world.dirtyChunks.clear();
  }

  setTitleCamera(elapsed) {
    const cfg = CONFIG.title;
    const angle = elapsed * cfg.orbitSpeed;
    this.camera.position.set(
      Math.cos(angle) * cfg.orbitRadius,
      cfg.orbitHeight,
      Math.sin(angle) * cfg.orbitRadius,
    );
    this.camera.lookAt(0, cfg.lookAtY, 0);
  }

  setDayAngle(angle) {
    this.dayAngle = angle;
  }

  updateDayCycle(dt, frozen = false) {
    if (!frozen) this.time += dt;
    const cycle = (this.time / CONFIG.sky.dayLength) * Math.PI * 2;
    const angle = this.dayAngleStart + cycle;
    this.dayAngle = angle;

    const elevation = Math.sin(angle);
    const day = smoothstep(-0.12, 0.24, elevation);
    const golden = clamp01(1 - Math.abs(elevation - 0.16) / 0.34);

    const sunDirection = this.sunVector
      .set(Math.cos(angle) * 0.92, Math.sin(angle), -0.34)
      .normalize();

    const top = this.topColor
      .copy(COLORS.nightTop)
      .lerp(COLORS.dayTop, day)
      .lerp(COLORS.goldenTop, golden * 0.35);
    const horizon = this.horizonColor
      .copy(COLORS.nightHorizon)
      .lerp(COLORS.dayHorizon, day)
      .lerp(COLORS.goldenHorizon, golden * 0.8);
    const bottom = this.bottomColor
      .copy(COLORS.nightBottom)
      .lerp(COLORS.dayBottom, day)
      .lerp(COLORS.goldenBottom, golden * 0.6);

    this.skyUniforms.topColor.value.copy(top);
    this.skyUniforms.horizonColor.value.copy(horizon);
    this.skyUniforms.bottomColor.value.copy(bottom);
    this.skyUniforms.sunColor.value.copy(COLORS.sunDisc).lerp(COLORS.sunLow, golden * 0.7);
    this.skyUniforms.sunDirection.value.copy(sunDirection);

    this.scene.fog.color.copy(horizon);
    this.renderer.setClearColor(horizon);

    this.sunLight.color.copy(COLORS.sunLow).lerp(COLORS.sunHigh, day);
    this.sunLight.intensity = 0.1 + 1.15 * day;
    this.sunLight.position.copy(sunDirection).multiplyScalar(120).add(this.lightOffset);

    this.ambient.intensity = 0.24 + 0.42 * day;
    this.ambient.color.copy(horizon);
    this.moonLight.intensity = 0.2 * (1 - day);

    this.sunDisc.position.copy(sunDirection).multiplyScalar(520);
    this.sunDisc.lookAt(0, 0, 0);
    this.sunDisc.visible = elevation > -0.12;
    this.sunDisc.material.opacity = clamp01((elevation + 0.12) * 5);

    this.moonDisc.position.copy(sunDirection).multiplyScalar(-520);
    this.moonDisc.lookAt(0, 0, 0);
    this.moonDisc.visible = elevation < 0.16;
    this.moonDisc.material.opacity = clamp01((0.16 - elevation) * 2.4) * 0.9;

    this.starMaterial.opacity = clamp01(1 - day * 1.5) * 0.95;
  }

  update(dt, elapsed, frozen = false) {
    this.updateDayCycle(dt, frozen);
    this.refreshDirtyChunks();

    for (const cloud of this.clouds) {
      cloud.position.x += cloud.userData.speed * dt;
      // Bob around a stored base height: adding a sin offset every frame would integrate
      // and make the drift frame-rate dependent.
      cloud.position.y = cloud.userData.baseY + Math.sin(elapsed * 0.25 + cloud.userData.bob) * 0.6;
      if (cloud.position.x > 210) cloud.position.x = -210;
    }
    this.stars.rotation.y = elapsed * 0.004;

    this.updateSparkles(dt);
    for (const mesh of this.plantMeshes.values()) {
      const sway = mesh.userData.sway ?? 0;
      mesh.rotation.z = Math.sin(elapsed * 1.3 + sway) * 0.05;
      mesh.rotation.x = Math.cos(elapsed * 0.9 + sway) * 0.03;
    }
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.maxPixelRatio));
    this.renderer.setSize(width, height);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
