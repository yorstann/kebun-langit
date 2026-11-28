// The look of the sky: gradient dome, sun and moon, stars, drifting clouds, fog and sunlight.

import * as THREE from 'three';
import { CONFIG } from './config.js';

const S = CONFIG.sky;

const PALETTES = CONFIG.palettes.map((entry) => ({
  p: entry.p,
  top: new THREE.Color(entry.top),
  mid: new THREE.Color(entry.mid),
  bottom: new THREE.Color(entry.bottom),
  fog: new THREE.Color(entry.fog),
  light: new THREE.Color(entry.light),
  lightIntensity: entry.lightIntensity,
  hemiSky: new THREE.Color(entry.hemiSky),
  hemiGround: new THREE.Color(entry.hemiGround),
  hemiIntensity: entry.hemiIntensity,
  sun: new THREE.Color(entry.sun),
  starOpacity: entry.starOpacity,
}));

const sample = {
  top: new THREE.Color(),
  mid: new THREE.Color(),
  bottom: new THREE.Color(),
  fog: new THREE.Color(),
  light: new THREE.Color(),
  hemiSky: new THREE.Color(),
  hemiGround: new THREE.Color(),
  sun: new THREE.Color(),
  lightIntensity: 1,
  hemiIntensity: 1,
  starOpacity: 0,
};

function samplePalette(phase) {
  const t = ((phase % 1) + 1) % 1;
  let i = 0;
  while (i < PALETTES.length - 2 && t > PALETTES[i + 1].p) i++;
  const a = PALETTES[i];
  const b = PALETTES[i + 1];
  const span = Math.max(1e-5, b.p - a.p);
  const k = Math.min(1, Math.max(0, (t - a.p) / span));

  sample.top.copy(a.top).lerp(b.top, k);
  sample.mid.copy(a.mid).lerp(b.mid, k);
  sample.bottom.copy(a.bottom).lerp(b.bottom, k);
  sample.fog.copy(a.fog).lerp(b.fog, k);
  sample.light.copy(a.light).lerp(b.light, k);
  sample.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, k);
  sample.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, k);
  sample.sun.copy(a.sun).lerp(b.sun, k);
  sample.lightIntensity = a.lightIntensity + (b.lightIntensity - a.lightIntensity) * k;
  sample.hemiIntensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * k;
  sample.starOpacity = a.starOpacity + (b.starOpacity - a.starOpacity) * k;
  return sample;
}

function radialTexture(stops) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function mergeBoxes(boxes) {
  const positions = [];
  const normals = [];
  const colors = [];
  const color = new THREE.Color(0xffffff);
  for (const box of boxes) {
    const source = new THREE.BoxGeometry(box.w, box.h, box.d).toNonIndexed();
    source.translate(box.x, box.y, box.z);
    const pos = source.attributes.position.array;
    const nor = source.attributes.normal.array;
    color.set(box.color ?? 0xffffff);
    for (let i = 0; i < pos.length; i += 3) {
      positions.push(pos[i], pos[i + 1], pos[i + 2]);
      normals.push(nor[i], nor[i + 1], nor[i + 2]);
      colors.push(color.r, color.g, color.b);
    }
    source.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

export class SkyRig {
  constructor(scene) {
    this.scene = scene;
    this.phase = CONFIG.day.startPhase;
    this.sunDirection = new THREE.Vector3(0.7, 0.4, 0.4).normalize();
    this.clouds = [];
    this.paintClock = 0;

    scene.fog = new THREE.Fog(0xcae5fa, S.fogNear, S.fogFar);

    this.buildDome();
    this.buildSunAndMoon();
    this.buildStars();
    this.buildClouds();
    this.buildLights();
    this.update(this.phase, 0);
  }

  buildDome() {
    this.domeCanvas = document.createElement('canvas');
    this.domeCanvas.width = 16;
    this.domeCanvas.height = 256;
    this.domeCtx = this.domeCanvas.getContext('2d');
    this.domeTexture = new THREE.CanvasTexture(this.domeCanvas);
    this.domeTexture.colorSpace = THREE.SRGBColorSpace;
    this.domeTexture.magFilter = THREE.LinearFilter;
    this.domeTexture.minFilter = THREE.LinearFilter;

    const geometry = new THREE.SphereGeometry(S.radius, 32, 20);
    const material = new THREE.MeshBasicMaterial({
      map: this.domeTexture,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.dome = new THREE.Mesh(geometry, material);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.scene.add(this.dome);
  }

  paintDome() {
    const { domeCtx: ctx, domeCanvas } = this;
    // Sphere UVs run v=0 at the south pole to v=1 at the zenith, so canvas y=0 is the zenith
    // and canvas y=0.5 lands on the horizon, where the haze belongs.
    const gradient = ctx.createLinearGradient(0, 0, 0, domeCanvas.height);
    gradient.addColorStop(0, `#${sample.top.getHexString()}`);
    gradient.addColorStop(0.34, `#${sample.top.clone().lerp(sample.mid, 0.65).getHexString()}`);
    gradient.addColorStop(0.46, `#${sample.mid.getHexString()}`);
    gradient.addColorStop(0.5, `#${sample.bottom.getHexString()}`);
    gradient.addColorStop(1, `#${sample.bottom.clone().multiplyScalar(0.9).getHexString()}`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, domeCanvas.width, domeCanvas.height);
    this.domeTexture.needsUpdate = true;
  }

  buildSunAndMoon() {
    const glow = radialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(255,255,255,0.85)'],
      [0.7, 'rgba(255,255,255,0.18)'],
      [1, 'rgba(255,255,255,0)'],
    ]);

    this.sunSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glow,
        color: 0xffe6b0,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    this.sunSprite.scale.set(130, 130, 1);
    this.scene.add(this.sunSprite);

    const moonGlow = radialTexture([
      [0, 'rgba(255,255,255,1)'],
      [0.4, 'rgba(226,238,255,0.55)'],
      [1, 'rgba(210,226,255,0)'],
    ]);
    this.moonSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: moonGlow,
        color: 0xdfe9ff,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        fog: false,
      }),
    );
    this.moonSprite.scale.set(46, 46, 1);
    this.scene.add(this.moonSprite);
  }

  buildStars() {
    const positions = [];
    for (let i = 0; i < S.stars; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.96 + 0.02);
      const r = S.radius * 0.95;
      const y = Math.cos(phi) * r;
      if (y < -20) continue;
      positions.push(
        Math.sin(phi) * Math.cos(theta) * r,
        y,
        Math.sin(phi) * Math.sin(theta) * r,
      );
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0xfdfbff,
      size: 2.4,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(geometry, material);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  buildClouds() {
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 1,
      metalness: 0,
      emissive: 0xc3dcf5,
      emissiveIntensity: 0.5,
      fog: true,
    });

    for (let i = 0; i < S.cloudPuffs; i++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 18 + Math.random() * S.cloudSpread;
      // A puff is a wide base with smaller mounds stacked on top, so it reads as cloud.
      const boxes = [];
      boxes.push({
        x: 0,
        y: 0,
        z: 0,
        w: 9 + Math.random() * 9,
        h: 2.2 + Math.random() * 1.4,
        d: 7 + Math.random() * 6,
        color: 0xffffff,
      });
      const mounds = 2 + Math.floor(Math.random() * 3);
      for (let c = 0; c < mounds; c++) {
        boxes.push({
          x: (Math.random() - 0.5) * 7,
          y: 1.1 + Math.random() * 1.1,
          z: (Math.random() - 0.5) * 5,
          w: 4 + Math.random() * 6,
          h: 1.4 + Math.random() * 1.4,
          d: 3.5 + Math.random() * 4,
          color: Math.random() > 0.6 ? 0xeef8ff : 0xffffff,
        });
      }
      const mesh = new THREE.Mesh(mergeBoxes(boxes), material);
      const [low, high] = S.cloudBand;
      mesh.position.set(
        Math.cos(angle) * distance,
        low + Math.random() * (high - low),
        Math.sin(angle) * distance,
      );
      mesh.scale.setScalar(0.9 + Math.random() * 0.7);
      mesh.rotation.y = Math.random() * Math.PI;
      this.scene.add(mesh);
      this.clouds.push({
        mesh,
        speed: 0.55 + Math.random() * 0.85,
        bob: Math.random() * Math.PI * 2,
        baseY: mesh.position.y,
      });
    }
  }

  buildLights() {
    this.sun = new THREE.DirectionalLight(0xfff3dc, 2.4);
    this.sun.castShadow = true;
    const size = CONFIG.render.shadowMapSize;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = CONFIG.render.shadowRadius;

    const extent = CONFIG.render.shadowExtent;
    const camera = this.sun.shadow.camera;
    camera.left = -extent;
    camera.right = extent;
    camera.top = extent;
    camera.bottom = -extent;
    camera.near = 1;
    camera.far = 260;
    camera.updateProjectionMatrix();

    this.sun.target.position.set(0, 0, 0);
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xc9e8ff, 0x7f9355, 0.78);
    this.scene.add(this.hemi);
  }

  update(phase, dt) {
    this.phase = phase;
    const palette = samplePalette(phase);

    const angle = phase * Math.PI * 2;
    this.sunDirection.set(Math.cos(angle) * 0.86, Math.sin(angle), 0.36).normalize();

    // Sun and moon travel opposite each other.
    this.sunSprite.position.copy(this.sunDirection).multiplyScalar(S.radius * 0.8);
    this.moonSprite.position.copy(this.sunDirection).multiplyScalar(-S.radius * 0.8);
    this.sunSprite.material.color.copy(palette.sun);
    this.sunSprite.material.opacity = Math.min(1, Math.max(0, this.sunDirection.y * 5 + 0.25));
    this.moonSprite.material.opacity = Math.min(0.95, Math.max(0, -this.sunDirection.y * 4 + 0.15));

    this.stars.material.opacity = palette.starOpacity;

    // At night the moon becomes the key light so the garden is still readable.
    const lightDirection = this.sunDirection.y > 0.03
      ? this.sunDirection
      : this.sunDirection.clone().multiplyScalar(-1);
    this.sun.position.copy(lightDirection).multiplyScalar(95);
    this.sun.color.copy(palette.light);
    this.sun.intensity = palette.lightIntensity;
    this.hemi.color.copy(palette.hemiSky);
    this.hemi.groundColor.copy(palette.hemiGround);
    this.hemi.intensity = palette.hemiIntensity;

    this.scene.fog.color.copy(palette.fog);

    this.paintClock += dt;
    if (this.paintClock > 0.18 || dt === 0) {
      this.paintClock = 0;
      this.paintDome();
    }

    for (const cloud of this.clouds) {
      cloud.mesh.position.x += S.wind.x * cloud.speed * dt;
      cloud.mesh.position.z += S.wind.z * cloud.speed * dt;
      cloud.bob += dt * 0.4;
      cloud.mesh.position.y = cloud.baseY + Math.sin(cloud.bob) * 0.5;
      const limit = S.cloudSpread + 40;
      if (cloud.mesh.position.x > limit) cloud.mesh.position.x -= limit * 2;
      if (cloud.mesh.position.z > limit) cloud.mesh.position.z -= limit * 2;
    }
  }

  setPhase(phase) {
    this.phase = phase;
    this.update(phase, 0);
  }
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  return renderer;
}
