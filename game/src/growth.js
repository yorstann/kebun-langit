// What a planted seed becomes, and how a grown tree takes shape.
//
// A seed picks its form once, when it is planted, from the design's weights:
// 50% grass tuft / flowers, 30% small tree, 20% dew-fruit bush. The sapling then
// only has to show that form growing — see planting.js for the 2 s tick clock.
import { CONFIG } from './config.js';
import { BlockKind, isPlantableKind } from './blocks.js';

export const SEED_FORMS = CONFIG.growth.forms;

// The stages every planting passes through, in order. `at` is seconds since planting.
export const GROWTH_STAGES = [
  { key: 'sapling', at: CONFIG.growth.stageAt[0] },
  { key: 'sprout', at: CONFIG.growth.stageAt[1] },
  { key: 'plant', at: CONFIG.growth.stageAt[2] },
  { key: 'mature', at: CONFIG.growth.stageAt[3] },
];

export const MATURE_STAGE = GROWTH_STAGES.length - 1;

// A small tree's stages: each one adds a taller trunk and a wider canopy, which is what
// keeps a grown tree inside the design's 6–10 new blocks.
export const TREE_STAGES = [
  { trunk: 2, canopy: 4 },
  { trunk: 3, canopy: 5 },
  { trunk: 4, canopy: 6 },
];

export function chooseForm(rng) {
  return rng.weighted(SEED_FORMS).key;
}

export function stageForAge(age) {
  let stage = 0;
  for (let i = 1; i < GROWTH_STAGES.length; i++) {
    if (age >= GROWTH_STAGES[i].at) stage = i;
  }
  return stage;
}

export function stageName(stage) {
  return GROWTH_STAGES[Math.min(stage, MATURE_STAGE)].key;
}

// ---------- the mature structures ----------

// `blocked` is supplied by planting.js: a growing structure must never fill the cell the
// player's body occupies or a cell where another sapling is already growing.
const free = (world, blocked, x, y, z) => world.getBlock(x, y, z) === 0 && !blocked(x, y, z);

// Places flowers in the planting cell and on any free neighbouring grass/soil, for a
// total of 1–3 new blocks.
function growFlowers(world, plant, rng, budget, blocked) {
  const spots = [{ x: plant.x, y: plant.y, z: plant.z }];
  const offsets = rng.shuffle([
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, -1],
  ]);
  for (const [dx, dz] of offsets) {
    const x = plant.x + dx;
    const z = plant.z + dz;
    if (!isPlantableKind(world.getBlock(x, plant.y - 1, z))) continue;
    if (!free(world, blocked, x, plant.y, z)) continue;
    spots.push({ x, y: plant.y, z });
  }

  let added = 0;
  for (const spot of spots) {
    if (added >= budget) break;
    if (!free(world, blocked, spot.x, spot.y, spot.z)) continue;
    if (world.setBlock(spot.x, spot.y, spot.z, BlockKind.SUNFLOWER)) added += 1;
  }
  return added;
}

// A trunk plus a crown, every cell checked first so a tree never overwrites terrain.
function growSmallTree(world, plant, rng, budget, blocked) {
  const stage = TREE_STAGES[rng.int(0, TREE_STAGES.length - 1)];
  let added = 0;

  let trunk = 0;
  for (let i = 0; i < stage.trunk && added < budget; i++) {
    if (!free(world, blocked, plant.x, plant.y + i, plant.z)) break;
    if (world.setBlock(plant.x, plant.y + i, plant.z, BlockKind.SKY_WOOD)) {
      added += 1;
      trunk += 1;
    }
  }
  if (trunk === 0) return added;

  const crownY = plant.y + trunk;
  const crown = rng.shuffle([
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
  ]);
  for (const [dx, dz] of crown) {
    if (added >= budget) break;
    if (!free(world, blocked, plant.x + dx, crownY, plant.z + dz)) continue;
    if (world.setBlock(plant.x + dx, crownY, plant.z + dz, BlockKind.LEAVES)) added += 1;
  }
  return added;
}

function growDewBush(world, plant, blocked) {
  if (!free(world, blocked, plant.x, plant.y, plant.z)) return 0;
  return world.setBlock(plant.x, plant.y, plant.z, BlockKind.DEW_FRUIT) ? 1 : 0;
}

// Turns a matured planting into real blocks. Returns how many blocks joined the island.
// `blocked` keeps growth out of the player and out of other plantings.
export function maturePlant(world, plant, rng, blocked = () => false) {
  const form = SEED_FORMS.find((entry) => entry.key === plant.form) ?? SEED_FORMS[0];
  const budget = rng.int(form.minBlocks, form.maxBlocks);

  if (plant.form === 'tree') return growSmallTree(world, plant, rng, budget, blocked);
  if (plant.form === 'bush') return growDewBush(world, plant, blocked);
  return growFlowers(world, plant, rng, budget, blocked);
}
