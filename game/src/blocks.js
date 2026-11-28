// The ten block kinds of Kebun Langit, with the flat-shaded palette from the design.
// Mining yields are declared here so the economy lives beside the blocks it pays out:
// every kind drops itself plus seeds, decor drops only seeds/fruit, and Dew Crystal
// pays Life back on top of its seed haul.

export const BlockKind = {
  SKY_GRASS: 1,
  SOIL: 2,
  CLOUD_STONE: 3,
  SKY_WOOD: 4,
  LEAVES: 5,
  SUNFLOWER: 6,
  DEW_FRUIT: 7,
  DEW_CRYSTAL: 8,
  CLOUD: 9,
  SKY_ROOT: 10,
};

const define = (id, name, color, overrides = {}) => ({
  id,
  name,
  color,
  seedYield: 1,
  hardness: 0.6,
  solid: true,
  plantable: false,
  dropsBlock: true,
  lifeOnMine: 0,
  ...overrides,
});

export const BLOCKS = {
  [BlockKind.SKY_GRASS]: define(BlockKind.SKY_GRASS, 'Sky Grass', 0x6abe30, { plantable: true }),
  [BlockKind.SOIL]: define(BlockKind.SOIL, 'Soil', 0x7a5230, { plantable: true }),
  [BlockKind.CLOUD_STONE]: define(BlockKind.CLOUD_STONE, 'Cloud Stone', 0x9db4cc, { hardness: 0.9 }),
  [BlockKind.SKY_WOOD]: define(BlockKind.SKY_WOOD, 'Sky Wood', 0xa9743f, {
    seedYield: 2,
    hardness: 0.7,
  }),
  [BlockKind.LEAVES]: define(BlockKind.LEAVES, 'Leaves', 0x4c9a2a, {
    seedYield: 2,
    hardness: 0.4,
  }),
  [BlockKind.SUNFLOWER]: define(BlockKind.SUNFLOWER, 'Sunflower', 0xf7c744, {
    seedYield: 3,
    hardness: 0.35,
    solid: false,
    dropsBlock: false,
  }),
  [BlockKind.DEW_FRUIT]: define(BlockKind.DEW_FRUIT, 'Dew Fruit', 0x7fe7ff, {
    seedYield: 0,
    hardness: 0.5,
    solid: false,
    dropsBlock: false,
    fruitYield: 1,
    lifeOnMine: 8,
    regrows: true,
  }),
  // The design's table pays out seeds + Life for a crystal, not a placeable block: leaving
  // dropsBlock on would fill the inventory with a kind the player can never select.
  [BlockKind.DEW_CRYSTAL]: define(BlockKind.DEW_CRYSTAL, 'Dew Crystal', 0x7fe7ff, {
    seedYield: 5,
    hardness: 1.5,
    lifeOnMine: 10,
    dropsBlock: false,
  }),
  [BlockKind.CLOUD]: define(BlockKind.CLOUD, 'Cloud', 0xf2fbff, { hardness: 0.35 }),
  [BlockKind.SKY_ROOT]: define(BlockKind.SKY_ROOT, 'Sky Root', 0x5b3b26, { hardness: 0.7 }),
};

// Kinds drawn as decor rather than a solid cube: the sunflower, the fruit bush
// and the crystal clusters.
export const DECOR_KINDS = new Set([
  BlockKind.SUNFLOWER,
  BlockKind.DEW_FRUIT,
  BlockKind.DEW_CRYSTAL,
]);

// The order Q cycles the placeable blocks in: terrain first, then the tree materials.
// Dew Crystal is absent on purpose — it drops seeds and Life, never a block to build with.
export const PLACEABLE_ORDER = [
  BlockKind.SKY_GRASS,
  BlockKind.SOIL,
  BlockKind.CLOUD_STONE,
  BlockKind.CLOUD,
  BlockKind.SKY_WOOD,
  BlockKind.LEAVES,
  BlockKind.SKY_ROOT,
];

// What one mining action of this kind pays out. The Life cost is separate because it is
// spent whether or not the block is worth much.
export function mineResult(kind) {
  const info = BLOCKS[kind];
  if (!info) return null;
  return {
    block: info.dropsBlock ? kind : 0,
    seeds: info.seedYield,
    fruit: info.fruitYield ?? 0,
    life: info.lifeOnMine,
    regrows: Boolean(info.regrows),
  };
}

export function blockInfo(kind) {
  return BLOCKS[kind] ?? null;
}

export function isSolidKind(kind) {
  const block = BLOCKS[kind];
  return Boolean(block && block.solid);
}

export function isPlantableKind(kind) {
  const block = BLOCKS[kind];
  return Boolean(block && block.plantable);
}
