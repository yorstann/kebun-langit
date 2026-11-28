// Mouse interaction: raycast the crosshair, hold left to mine through crack stages,
// right-click to place a block or plant a seed. Left and right never run at once.
import { CONFIG } from './config.js';
import { BlockKind, blockInfo, isPlantableKind, mineResult } from './blocks.js';

export class Mining {
  constructor(session) {
    this.session = session;
    this.world = session.world;
    this.aim = null;
    this.target = null;
    this.progress = 0;
    this.leftDown = false;
    this.rightDown = false;
    this.bindEvents();
  }

  bindEvents() {
    document.addEventListener('contextmenu', (event) => event.preventDefault());

    document.addEventListener('mousedown', (event) => {
      if (!this.active()) return;
      if (event.button === 0) {
        if (this.rightDown) return; // one button at a time
        this.leftDown = true;
        this.progress = 0;
        this.target = null;
      } else if (event.button === 2) {
        if (this.leftDown) return;
        this.rightDown = true;
        this.useSelected();
      }
    });

    document.addEventListener('mouseup', (event) => {
      if (event.button === 0) {
        this.leftDown = false;
        this.clearMining();
      } else if (event.button === 2) {
        this.rightDown = false;
      }
    });

    window.addEventListener('blur', () => {
      this.leftDown = false;
      this.rightDown = false;
      this.clearMining();
      this.session.renderer.setHighlight(null);
      this.session.renderer.setCrack(null, 0);
    });
  }

  active() {
    return this.session.player.enabled && document.pointerLockElement === this.session.canvas;
  }

  look() {
    return this.session.player.getLookDirection();
  }

  refreshAim() {
    return this.world.raycast(this.session.camera.position, this.look(), CONFIG.mining.reach);
  }

  update(dt) {
    const renderer = this.session.renderer;
    if (!this.active()) {
      this.leftDown = false;
      this.rightDown = false;
      this.clearMining();
      this.aim = null;
      renderer.setHighlight(null);
      renderer.setCrack(null, 0);
      return;
    }

    const hit = this.refreshAim();
    this.aim = hit;
    renderer.setHighlight(hit);

    if (!hit || !this.leftDown) {
      this.target = null;
      this.progress = 0;
      renderer.setCrack(null, 0);
      return;
    }

    const sameTarget =
      this.target &&
      this.target.x === hit.x &&
      this.target.y === hit.y &&
      this.target.z === hit.z;
    if (!sameTarget) {
      this.target = { x: hit.x, y: hit.y, z: hit.z };
      this.progress = 0;
    }

    const kind = this.world.getBlock(hit.x, hit.y, hit.z);
    const info = blockInfo(kind);
    if (!info) {
      this.clearMining();
      renderer.setCrack(null, 0);
      return;
    }

    this.progress += dt;
    const ratio = Math.min(1, this.progress / info.hardness);
    const stages = CONFIG.mining.crackStages;
    const stage = ratio >= 1 ? stages : Math.min(stages, 1 + Math.floor(ratio * (stages - 1)));
    renderer.setCrack(hit, stage);

    if (ratio >= 1) this.mine(hit, kind, info);
  }

  mine(hit, kind, info) {
    const session = this.session;
    const result = mineResult(kind);
    if (!result) return;

    session.world.removeBlock(hit.x, hit.y, hit.z);
    if (result.block) session.inventory.addBlock(result.block);
    if (result.seeds) session.inventory.seeds += result.seeds;
    if (result.fruit) session.inventory.fruit += result.fruit;

    const cost = kind === BlockKind.DEW_CRYSTAL ? CONFIG.life.crystalCost : CONFIG.life.mineCost;
    session.spendLife(cost);
    if (result.life) session.addLife(result.life);

    session.planting.onBlockMined(hit.x, hit.y, hit.z);
    if (result.regrows) session.planting.scheduleRegrow(hit.x, hit.y, hit.z);

    session.sparkle(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, 12);
    session.sfx.mine(cost);

    const parts = [];
    if (result.block) parts.push(`+1 ${info.name}`);
    if (result.seeds) parts.push(`+${result.seeds} benih`);
    if (result.fruit) parts.push(`+${result.fruit} buah`);
    parts.push(`Life −${cost}`);
    session.toast(parts.join(' · '));

    this.progress = 0;
    this.target = null;
    session.renderer.setCrack(null, 0);
  }

  clearMining() {
    this.target = null;
    this.progress = 0;
  }

  // ---------- right-click actions ----------

  useSelected() {
    const slot = this.session.hotbar.slot;
    if (slot === 1) this.plantSeed();
    else if (slot === 2) this.eatFruit();
    else this.placeBlock();
  }

  placeBlock() {
    const session = this.session;
    const hit = this.refreshAim();
    if (!hit || (hit.normal.x === 0 && hit.normal.y === 0 && hit.normal.z === 0)) return;

    // Only a solid face can hold a new block: aiming at a flower or fruit bush would else
    // drop a cube in mid-air beside it.
    if (!session.world.isSolid(hit.x, hit.y, hit.z)) {
      session.sfx.deny();
      session.toast('Arahkan ke blok padat untuk menaruh');
      return;
    }

    const x = hit.x + hit.normal.x;
    const y = hit.y + hit.normal.y;
    const z = hit.z + hit.normal.z;
    if (y < CONFIG.world.minY || y > CONFIG.world.maxY) return;
    if (session.world.getBlock(x, y, z) !== 0) return;
    if (session.planting.plantAt(x, y, z)) return;
    if (this.overlapsPlayer(x, y, z)) return;

    const kind = session.hotbar.blockKind;
    const info = blockInfo(kind);
    if (!info) return;
    if (!session.inventory.takeBlock(kind)) {
      session.sfx.deny();
      session.toast(`Tidak ada ${info.name}`);
      return;
    }

    session.world.setBlock(x, y, z, kind);
    session.sparkle(x + 0.5, y + 0.5, z + 0.5, 6);
    session.sfx.place();
  }

  plantSeed() {
    const session = this.session;
    const hit = this.refreshAim();
    if (!hit) return;

    if (hit.normal.y !== 1) {
      session.toast('Tanam di atas Sky Grass atau Soil');
      return;
    }
    if (!isPlantableKind(session.world.getBlock(hit.x, hit.y, hit.z))) {
      session.toast('Tanah ini tidak bisa ditanami');
      return;
    }
    const y = hit.y + 1;
    if (session.world.getBlock(hit.x, y, hit.z) !== 0) return;
    if (session.planting.plantAt(hit.x, y, hit.z)) {
      session.toast('Sudah ada benih di sini');
      return;
    }
    if (session.inventory.seeds <= 0) {
      session.sfx.deny();
      session.toast('Benih habis — tambang blok untuk benih');
      return;
    }
    if (!session.planting.plantSeed(hit.x, y, hit.z)) return;

    session.inventory.seeds -= 1;
    session.addLife(CONFIG.life.plantGain);
    session.sparkle(hit.x + 0.5, y + 0.3, hit.z + 0.5, 10);
    session.sfx.plant();
    session.toast(`Benih ditanam · Life +${CONFIG.life.plantGain}`);
  }

  eatFruit() {
    const session = this.session;
    if (session.inventory.fruit <= 0) {
      session.sfx.deny();
      session.toast('Belum ada buah');
      return;
    }
    session.inventory.fruit -= 1;
    session.addLife(CONFIG.life.fruitGain);
    session.sfx.fruit();
    session.toast(`Buah dimakan · Life +${CONFIG.life.fruitGain}`);
  }

  // Refuses to drop a block into the space the player's body occupies.
  overlapsPlayer(x, y, z) {
    const player = this.session.player;
    const radius = CONFIG.player.radius;
    const p = player.position;
    const minX = p.x - radius;
    const maxX = p.x + radius;
    const minY = p.y;
    const maxY = p.y + CONFIG.player.height;
    const minZ = p.z - radius;
    const maxZ = p.z + radius;
    return maxX > x && minX < x + 1 && maxY > y && minY < y + 1 && maxZ > z && minZ < z + 1;
  }
}
