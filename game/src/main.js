// Boot and the game state machine: title → playing → paused, with the render loop.
import { GameRenderer } from './render.js';
import { World } from './world.js';
import { Player } from './player.js';

const canvas = document.getElementById('game');
const titleScreen = document.getElementById('title');
const pauseScreen = document.getElementById('pause');
const hud = document.getElementById('hud');
const hint = document.getElementById('hint');
const bestLabel = document.getElementById('best');
const playButton = document.getElementById('play');
const resumeButton = document.getElementById('resume');

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isFinite(seedParam) && seedParam >= 0
  ? seedParam >>> 0
  : (Math.random() * 0xffffffff) >>> 0;

const world = new World(seed);
const gameRenderer = new GameRenderer(canvas, world);
const player = new Player(world, gameRenderer.camera, canvas);

let state = 'title';
let elapsed = 0;
let hintTimer = 0;

player.onFall = () => {
  player.spawn();
};

function showBestScore() {
  try {
    const best = Number.parseInt(localStorage.getItem('kebunLangitBest') ?? '', 10);
    bestLabel.textContent = Number.isFinite(best) ? String(best) : '—';
  } catch {
    bestLabel.textContent = '—';
  }
}

function requestLock() {
  const result = canvas.requestPointerLock();
  if (result && typeof result.catch === 'function') result.catch(() => {});
}

function showHint() {
  hint.classList.remove('fade');
  window.clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => hint.classList.add('fade'), 10000);
}

function startPlaying() {
  titleScreen.classList.add('hidden');
  pauseScreen.classList.add('hidden');
  hud.classList.remove('hidden');
  player.spawn();
  player.setEnabled(true);
  state = 'playing';
  showHint();
  requestLock();
}

function markPlaying() {
  state = 'playing';
  pauseScreen.classList.add('hidden');
  player.setEnabled(true);
}

function pausePlaying() {
  if (state !== 'playing') return;
  state = 'paused';
  player.setEnabled(false);
  gameRenderer.setHighlight(null);
  pauseScreen.classList.remove('hidden');
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function resumePlaying() {
  if (state !== 'paused') return;
  if (document.pointerLockElement === canvas) markPlaying();
  else requestLock();
}

function beginFromTitle() {
  if (state !== 'title') return;
  startPlaying();
}

playButton.addEventListener('click', beginFromTitle);
resumeButton.addEventListener('click', resumePlaying);

canvas.addEventListener('click', () => {
  if (state === 'playing' && document.pointerLockElement !== canvas) requestLock();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (locked && state === 'paused') markPlaying();
  else if (!locked && state === 'playing') pausePlaying();
});


window.addEventListener('keydown', (event) => {
  if (state === 'title' && (event.code === 'Enter' || event.code === 'Space')) {
    event.preventDefault();
    beginFromTitle();
  } else if (state === 'playing' && event.code === 'Escape') {
    pausePlaying();
  }
});

window.addEventListener('resize', () => gameRenderer.resize());

function frame(now) {
  const dt = Math.min((now - frame.last) / 1000 || 0, 0.05);
  frame.last = now;

  if (state === 'playing') {
    elapsed += dt;
    player.update(dt);
    const hit = world.raycast(gameRenderer.camera.position, player.getLookDirection(), 5);
    gameRenderer.setHighlight(hit);
    gameRenderer.update(dt, elapsed);
  } else {
    elapsed += dt;
    gameRenderer.setHighlight(null);
    if (state === 'title') gameRenderer.setTitleCamera(elapsed);
    gameRenderer.update(state === 'title' ? dt : 0, elapsed, true);
  }

  gameRenderer.render();
  window.requestAnimationFrame(frame);
}

// A small handle for debugging and for staging screenshot scenes later.
window.__kebun = {
  seed,
  world,
  renderer: gameRenderer,
  player,
  get state() {
    return state;
  },
  start: startPlaying,
};

showBestScore();
gameRenderer.setTitleCamera(0);
frame.last = performance.now();
window.requestAnimationFrame(frame);
