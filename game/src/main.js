// Boot and the game state machine: title → playing → paused, with the render loop.
// Also owns the run's economy — what the player is carrying, the island's Life, and the
// HUD that reads it all back.
import { GameRenderer } from './render.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Mining } from './mining.js';
import { Planting } from './planting.js';
import { CONFIG } from './config.js';
import { BlockKind, blockInfo, PLACEABLE_ORDER } from './blocks.js';

const canvas = document.getElementById('game');
const titleScreen = document.getElementById('title');
const pauseScreen = document.getElementById('pause');
const hud = document.getElementById('hud');
const hint = document.getElementById('hint');
const bestLabel = document.getElementById('best');
const playButton = document.getElementById('play');
const resumeButton = document.getElementById('resume');
const toastEl = document.getElementById('toast');

const hudRefs = {
  lifeValue: document.getElementById('life-value'),
  lifeFill: document.getElementById('life-fill'),
  massValue: document.getElementById('mass-value'),
  massFill: document.getElementById('mass-fill'),
  massGoal: document.getElementById('mass-goal'),
  seedCount: document.getElementById('seed-count'),
  blockCount: document.getElementById('block-count'),
  grownCount: document.getElementById('grown-count'),
  slotBlock: document.getElementById('slot-block'),
  slotBlockCount: document.getElementById('slot-block-count'),
  slotSeedCount: document.getElementById('slot-seed-count'),
  slotFruitCount: document.getElementById('slot-fruit-count'),
  slots: Array.from(document.querySelectorAll('#hotbar .slot')),
};

hudRefs.massGoal.textContent = `goal ${CONFIG.island.goalPercent}%`;

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isFinite(seedParam) && seedParam >= 0
  ? seedParam >>> 0
  : (Math.random() * 0xffffffff) >>> 0;

const world = new World(seed);
const gameRenderer = new GameRenderer(canvas, world);
const player = new Player(world, gameRenderer.camera, canvas);

// ---------- sound: WebAudio synth only, nothing downloaded ----------

const sfx = {
  ctx: null,
  muted: false,

  ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },

  tone(freq, duration, { type = 'sine', gain = 0.05, delay = 0, slide = 0 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), start + duration);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  },

  mine(cost) {
    this.tone(190, 0.16, { type: 'triangle', gain: cost > 2 ? 0.08 : 0.07, slide: -80 });
  },
  place() {
    this.tone(310, 0.09, { type: 'square', gain: 0.03 });
  },
  plant() {
    this.tone(523.25, 0.2, { gain: 0.05 });
    this.tone(783.99, 0.26, { gain: 0.035, delay: 0.06 });
  },
  growth() {
    this.tone(880, 0.16, { gain: 0.028 });
    this.tone(1318.51, 0.2, { gain: 0.022, delay: 0.05 });
  },
  fruit() {
    this.tone(660, 0.1, { gain: 0.05 });
    this.tone(990, 0.16, { gain: 0.038, delay: 0.05 });
  },
  deny() {
    this.tone(150, 0.12, { type: 'sawtooth', gain: 0.025 });
  },
};

// ---------- the run: inventory, Life, hotbar ----------

const inventory = {
  seeds: CONFIG.inventory.startSeeds,
  fruit: 0,
  blocks: new Map(),

  addBlock(kind, amount = 1) {
    this.blocks.set(kind, (this.blocks.get(kind) ?? 0) + amount);
  },

  blockCount(kind) {
    return this.blocks.get(kind) ?? 0;
  },

  takeBlock(kind) {
    const held = this.blockCount(kind);
    if (held <= 0) return false;
    if (held === 1) this.blocks.delete(kind);
    else this.blocks.set(kind, held - 1);
    return true;
  },

  get blockTotal() {
    let total = 0;
    for (const amount of this.blocks.values()) total += amount;
    return total;
  },

  ownedKinds() {
    return PLACEABLE_ORDER.filter((kind) => this.blockCount(kind) > 0);
  },
};

const life = {
  value: CONFIG.life.start,
  warned: false,
  add(amount) {
    this.value = Math.min(CONFIG.life.max, this.value + amount);
    if (this.value >= CONFIG.life.warningAt) this.warned = false;
  },
  spend(amount) {
    this.value = Math.max(0, this.value - amount);
    // Warn once when crossing down, not on every block mined below the line.
    if (this.value < CONFIG.life.warningAt && !this.warned) {
      this.warned = true;
      toast('Pulau merana! Tanam benih!');
    }
  },
};

const run = { grown: 0 };

let toastTimer = 0;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1600);
}

const session = {
  world,
  canvas,
  player,
  camera: gameRenderer.camera,
  renderer: gameRenderer,
  inventory,
  hotbar: { slot: 0, blockKind: BlockKind.SKY_GRASS },
  addLife: (amount) => life.add(amount),
  spendLife: (amount) => life.spend(amount),
  addGrown(blocks) {
    run.grown += blocks;
  },
  sparkle(x, y, z, count = 10) {
    gameRenderer.spawnSparkles(x, y, z, count);
  },
  sfx,
  toast,
  view: {
    addPlant: (plant) => gameRenderer.updatePlant(plant),
    updatePlant: (plant) => gameRenderer.updatePlant(plant),
    removePlant: (plant) => gameRenderer.removePlant(plant),
  },
};

const planting = new Planting(session);
const mining = new Mining(session);
session.planting = planting;
session.mining = mining;

// ---------- HUD ----------

const hudCache = new Map();
function write(key, element, value, property = 'textContent') {
  if (hudCache.get(key) === value) return;
  hudCache.set(key, value);
  if (property === 'width') element.style.width = value;
  else element.textContent = value;
}

function updateHud() {
  const lifeValue = Math.round(life.value);
  write('life', hudRefs.lifeValue, String(lifeValue));
  write('lifeWidth', hudRefs.lifeFill, `${(life.value / CONFIG.life.max) * 100}%`, 'width');
  const lifeClass =
    life.value < CONFIG.life.warningAt ? 'critical' : life.value < CONFIG.life.lowAt ? 'low' : '';
  if (hudCache.get('lifeClass') !== lifeClass) {
    hudCache.set('lifeClass', lifeClass);
    hudRefs.lifeFill.className = lifeClass;
  }

  // One decimal: a single planted flower is only ~0.03% of the island, and at whole
  // percentages the bar would sit frozen at 100% for the first few dozen plantings.
  const mass = world.massPercent();
  write('mass', hudRefs.massValue, `${mass.toFixed(1)}%`);
  write(
    'massWidth',
    hudRefs.massFill,
    `${Math.min(100, (mass / CONFIG.island.goalPercent) * 100)}%`,
    'width',
  );

  write('seeds', hudRefs.seedCount, String(inventory.seeds));
  write('blocks', hudRefs.blockCount, String(inventory.blockTotal));
  write('grown', hudRefs.grownCount, String(run.grown));

  const kind = session.hotbar.blockKind;
  const info = blockInfo(kind);
  write('slotBlock', hudRefs.slotBlock, info ? info.name : '—');
  write('slotBlockCount', hudRefs.slotBlockCount, String(inventory.blockCount(kind)));
  write('slotSeedCount', hudRefs.slotSeedCount, String(inventory.seeds));
  write('slotFruitCount', hudRefs.slotFruitCount, String(inventory.fruit));

  const slot = session.hotbar.slot;
  if (hudCache.get('slot') !== slot) {
    hudCache.set('slot', slot);
    hudRefs.slots.forEach((element, index) => element.classList.toggle('active', index === slot));
  }
}

function selectSlot(slot) {
  session.hotbar.slot = ((slot % 3) + 3) % 3;
  if (session.hotbar.slot === 0) {
    const owned = inventory.ownedKinds();
    if (owned.length > 0 && !owned.includes(session.hotbar.blockKind)) {
      session.hotbar.blockKind = owned[0];
    }
  }
  updateHud();
}

// Q cycles the block type: through what the player is carrying, or the full palette.
function cycleBlockType(direction = 1) {
  const owned = inventory.ownedKinds();
  const list = owned.length > 0 ? owned : PLACEABLE_ORDER;
  const current = list.indexOf(session.hotbar.blockKind);
  const next = list[(current + direction + list.length) % list.length];
  session.hotbar.blockKind = next;
  session.hotbar.slot = 0;
  updateHud();
  const info = blockInfo(next);
  if (info) toast(info.name);
}

// ---------- state machine ----------

let state = 'title';
let elapsed = 0;
let hintTimer = 0;

player.onFall = () => {
  player.spawn();
  toast('Kamu jatuh dari langit…');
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
  updateHud();
  showHint();
  sfx.ensure();
  requestLock();
}

function markPlaying() {
  state = 'playing';
  pauseScreen.classList.add('hidden');
  player.setEnabled(true);
  sfx.ensure();
}

function pausePlaying() {
  if (state !== 'playing') return;
  state = 'paused';
  player.setEnabled(false);
  gameRenderer.setHighlight(null);
  gameRenderer.setCrack(null, 0);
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
// The title says "click to play", so anywhere on it should start the run.
titleScreen.addEventListener('click', beginFromTitle);
resumeButton.addEventListener('click', resumePlaying);

canvas.addEventListener('click', () => {
  if (state === 'playing' && document.pointerLockElement !== canvas) requestLock();
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (locked && state === 'paused') markPlaying();
  else if (!locked && state === 'playing') pausePlaying();
});

window.addEventListener('wheel', (event) => {
  if (state !== 'playing' || document.pointerLockElement !== canvas) return;
  if (event.deltaY === 0) return;
  selectSlot(session.hotbar.slot + (event.deltaY > 0 ? 1 : -1));
}, { passive: true });

window.addEventListener('keydown', (event) => {
  if (state === 'title' && (event.code === 'Enter' || event.code === 'Space')) {
    event.preventDefault();
    beginFromTitle();
    return;
  }
  if (state === 'playing' && event.code === 'Escape') {
    pausePlaying();
    return;
  }
  if (state === 'paused' && event.code === 'Space') {
    event.preventDefault();
    resumePlaying();
    return;
  }
  if (event.code === 'KeyM') {
    sfx.muted = !sfx.muted;
    toast(sfx.muted ? 'Suara mati' : 'Suara hidup');
    return;
  }
  if (state !== 'playing') return;

  if (event.code === 'Digit1') selectSlot(0);
  else if (event.code === 'Digit2') selectSlot(1);
  else if (event.code === 'Digit3') selectSlot(2);
  else if (event.code === 'KeyQ') {
    cycleBlockType(event.shiftKey ? -1 : 1);
  }
});

window.addEventListener('resize', () => gameRenderer.resize());

function frame(now) {
  const dt = Math.min((now - frame.last) / 1000 || 0, 0.05);
  frame.last = now;

  if (state === 'playing') {
    elapsed += dt;
    player.update(dt);
    mining.update(dt);
    planting.update(dt);
    gameRenderer.update(dt, elapsed);
    updateHud();
  } else {
    elapsed += dt;
    gameRenderer.setHighlight(null);
    gameRenderer.setCrack(null, 0);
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
  session,
  inventory,
  life,
  planting,
  mining,
  get state() {
    return state;
  },
  start: startPlaying,
  hud: updateHud,
};

showBestScore();
updateHud();
gameRenderer.setTitleCamera(0);
frame.last = performance.now();
window.requestAnimationFrame(frame);
