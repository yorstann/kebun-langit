// Planted seeds: the sapling, its growth ticks, and the bushes that regrow after harvest.
//
// Growth is tick-driven (every 2 s in CONFIG.growth), so a planting reaches mature at 30 s
// exactly as the design asks, and every stage change is announced to the view (for the
// sapling mesh), the particle system and the audio synth.
import { CONFIG } from './config.js';
import { RNG } from './random.js';
import { BlockKind } from './blocks.js';
import { chooseForm, stageForAge, stageName, maturePlant, MATURE_STAGE } from './growth.js';

const FORM_NAMES = { flowers: 'bunga', tree: 'pohon', bush: 'semak buah' };

export class Planting {
  constructor(session) {
    this.session = session;
    this.world = session.world;
    this.rng = new RNG((this.world.seed ^ 0x9e3779b9) >>> 0);
    this.plants = [];
    this.regrows = [];
    this.nextId = 1;
    this.tickClock = 0;
  }

  // Plants a sapling in the cell above a grass/soil block. Returns the plant or null.
  // A sapling is not a block, so without this guard a second seed could be planted into
  // the very same cell and two plants would grow out of one spot.
  plantSeed(x, y, z) {
    if (this.world.getBlock(x, y, z) !== 0) return null;
    if (this.plantAt(x, y, z)) return null;
    const plant = {
      id: this.nextId++,
      x,
      y,
      z,
      age: 0,
      stage: 0,
      form: chooseForm(this.rng),
      sway: this.rng.float(0, Math.PI * 2),
    };
    this.plants.push(plant);
    this.session.view.addPlant(plant);
    return plant;
  }

  plantAt(x, y, z) {
    return this.plants.find((plant) => plant.x === x && plant.y === y && plant.z === z) ?? null;
  }

  update(dt) {
    const tick = CONFIG.growth.tick;
    this.tickClock += dt;
    while (this.tickClock >= tick) {
      this.tickClock -= tick;
      this.tickPlants(tick);
    }
    this.updateRegrows(dt);
  }

  tickPlants(tick) {
    const survivors = [];
    for (const plant of this.plants) {
      plant.age += tick;
      const stage = stageForAge(plant.age);
      if (stage !== plant.stage) {
        plant.stage = stage;
        this.session.sparkle(plant.x + 0.5, plant.y + 0.4, plant.z + 0.5, 14);
        this.session.sfx.growth();
        if (stage >= MATURE_STAGE) {
          const blocked = (x, y, z) => this.isBlocked(x, y, z, plant.id);
          const grown = maturePlant(this.world, plant, this.rng, blocked);
          this.session.view.removePlant(plant);
          this.session.addGrown(grown);
          this.session.sparkle(plant.x + 0.5, plant.y + 0.9, plant.z + 0.5, 18);
          if (grown > 0) this.session.toast(`Mekar: ${FORM_NAMES[plant.form] ?? 'tanaman'} (+${grown})`);
          continue;
        }
        this.session.view.updatePlant(plant);
        this.session.toast(`Tumbuh: ${stageName(stage)}`);
      }
      survivors.push(plant);
    }
    this.plants = survivors;
  }

  // True for a cell a growing structure must leave alone: the player's body, or another
  // planting's cell (the one currently maturing is ignored so it can fill its own spot).
  isBlocked(x, y, z, ignoreId) {
    for (const other of this.plants) {
      if (other.id !== ignoreId && other.x === x && other.y === y && other.z === z) return true;
    }
    const player = this.session.player;
    if (!player) return false;
    const radius = CONFIG.player.radius;
    const p = player.position;
    return (
      p.x + radius > x &&
      p.x - radius < x + 1 &&
      p.y + CONFIG.player.height > y &&
      p.y < y + 1 &&
      p.z + radius > z &&
      p.z - radius < z + 1
    );
  }

  // A harvested Dew Fruit bush comes back after CONFIG.growth.fruitRegrow seconds.
  scheduleRegrow(x, y, z) {
    this.regrows.push({ x, y, z, timer: CONFIG.growth.fruitRegrow });
  }

  updateRegrows(dt) {
    if (this.regrows.length === 0) return;
    const pending = [];
    for (const bush of this.regrows) {
      bush.timer -= dt;
      if (bush.timer > 0) {
        pending.push(bush);
        continue;
      }
      if (this.world.getBlock(bush.x, bush.y, bush.z) !== 0) continue;
      this.world.setBlock(bush.x, bush.y, bush.z, BlockKind.DEW_FRUIT);
      this.session.sparkle(bush.x + 0.5, bush.y + 0.6, bush.z + 0.5, 10);
    }
    this.regrows = pending;
  }

  // Losing the ground under a planting (or the planting cell itself) uproots it.
  onBlockMined(x, y, z) {
    const survivors = [];
    for (const plant of this.plants) {
      const sameCell = plant.x === x && plant.y === y && plant.z === z;
      const lostGround = plant.x === x && plant.y === y + 1 && plant.z === z;
      if (sameCell || lostGround) {
        this.session.view.removePlant(plant);
        continue;
      }
      survivors.push(plant);
    }
    this.plants = survivors;
    this.regrows = this.regrows.filter((bush) => bush.x !== x || bush.y !== y || bush.z !== z);
  }
}
