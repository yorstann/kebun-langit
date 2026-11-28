// Boot: renderer, the island, the day clock and the title / play / pause state machine.

import * as THREE from 'three';
import { CONFIG } from './config.js';
import { seedFromUrl } from './random.js';
import { World } from './world.js';
import { Player } from './player.js';
import { SkyRig, createRenderer } from './render.js';

const canvas = document.getElementById('game');
const titleScreen = document.getElementById('title');
const pauseScreen = document.getElementById('pause');
const crosshair = document.getElementById('crosshair');
const seedTag = document.getElementById('seedTag');
const bestLabel = document.getElementById('bestScore');

const renderer = createRenderer(canvas);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  CONFIG.render.fov,
  window.innerWidth / window.innerHeight,
  CONFIG.render.near,
  CONFIG.render.far,
);
const sky = new SkyRig(scene);
const player = new Player(camera, canvas);

const state = {
  mode: 'title', // 'title' | 'playing' | 'paused'
  seed: seedFromUrl(),
  world: null,
  island: null,
  dayClock: CONFIG.day.startPhase,
  titleClock: 0,
  best: readBest(),
};

function readBest() {
  try {
    return Number(window.localStorage.getItem('kebunLangit.best') || 0) || 0;
  } catch {
    return 0;
  }
}

function showBest() {
  if (bestLabel) bestLabel.textContent = state.best > 0 ? String(state.best) : '—';
}

function disposeTree(root) {
  root.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
  });
}

function loadIsland(seed) {
  const world = new World(seed);
  if (state.island) {
    scene.remove(state.island);
    disposeTree(state.island);
  }
  state.world = world;
  state.island = world.buildMeshes();
  scene.add(state.island);
  player.spawnAt(world);
  if (seedTag) seedTag.textContent = `seed ${world.seed}`;
  return world;
}

function startPlay() {
  if (!state.world) loadIsland(state.seed);
  state.mode = 'playing';
  titleScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  crosshair.classList.remove('hidden');
  player.enabled = true;
  player.syncCamera();
  player.requestLock();
}

function pauseGame() {
  if (state.mode !== 'playing') return;
  state.mode = 'paused';
  player.enabled = false;
  pauseScreen.classList.remove('hidden');
  crosshair.classList.add('hidden');
}

function resumeGame() {
  if (state.mode !== 'paused') return;
  state.mode = 'playing';
  pauseScreen.classList.add('hidden');
  crosshair.classList.remove('hidden');
  player.enabled = true;
  player.requestLock();
}

function newIsland(playing = state.mode === 'playing') {
  state.seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
  state.dayClock = CONFIG.day.startPhase;
  loadIsland(state.seed);
  if (playing) {
    player.enabled = true;
    player.syncCamera();
    player.requestLock();
  }
}

function respawn() {
  if (!state.world) return;
  player.spawnAt(state.world);
  player.enabled = state.mode === 'playing';
}

player.onLockChange = (locked) => {
  if (!locked && state.mode === 'playing') pauseGame();
};
player.onRestart = () => newIsland();

titleScreen.addEventListener('click', () => {
  if (state.mode === 'paused') resumeGame();
  else if (state.mode === 'title') startPlay();
});
pauseScreen.addEventListener('click', resumeGame);

canvas.addEventListener('click', () => {
  if (state.mode === 'playing' && !player.locked) player.requestLock();
});
canvas.addEventListener('contextmenu', (event) => event.preventDefault());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
});

function updateTitleCamera() {
  const t = CONFIG.titleCamera;
  const angle = state.titleClock * t.orbitSpeed;
  camera.position.set(Math.cos(angle) * t.radius, t.height, Math.sin(angle) * t.radius);
  camera.lookAt(t.lookAt[0], t.lookAt[1], t.lookAt[2]);
}

let lastTime = performance.now();

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (state.mode === 'playing') {
    state.dayClock = (state.dayClock + dt / CONFIG.day.lengthSeconds) % 1;
    sky.update(state.dayClock, dt);
    player.update(dt, state.world);
    if (player.position.y < CONFIG.player.killPlaneY) respawn();
  } else if (state.mode === 'title') {
    state.titleClock += dt;
    sky.update(CONFIG.day.startPhase, dt);
    updateTitleCamera();
  } else {
    sky.update(state.dayClock, dt);
  }

  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

loadIsland(state.seed);
showBest();
updateTitleCamera();
requestAnimationFrame(frame);

// Handy for screenshots and debugging; later prompts build on this.
window.__kebun = { state, player, sky, scene, camera, renderer, newIsland };
