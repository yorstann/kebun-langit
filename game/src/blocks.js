// The ten block kinds of Kebun Langit, with the flat-shaded palette from the design.
// Mining yields are declared here so the economy lives beside the blocks it pays out.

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

export const BLOCKS = {
  [BlockKind.SKY_GRASS]: {
    id: BlockKind.SKY_GRASS,
    name: 'Sky Grass',
    color: 0x6abe30,
    seedYield: 1,
    hardness: 0.6,
    solid: true,
    plantable: true,
  },
  [BlockKind.SOIL]: {
    id: BlockKind.SOIL,
    name: 'Soil',
    color: 0x7a5230,
    seedYield: 1,
    hardness: 0.6,
    solid: true,
    plantable: true,
  },
  [BlockKind.CLOUD_STONE]: {
    id: BlockKind.CLOUD_STONE,
    name: 'Cloud Stone',
    color: 0x9db4cc,
    seedYield: 1,
    hardness: 0.9,
    solid: true,
    plantable: false,
  },
  [BlockKind.SKY_WOOD]: {
    id: BlockKind.SKY_WOOD,
    name: 'Sky Wood',
    color: 0xa9743f,
    seedYield: 2,
    hardness: 0.7,
    solid: true,
    plantable: false,
  },
  [BlockKind.LEAVES]: {
    id: BlockKind.LEAVES,
    name: 'Leaves',
    color: 0x4c9a2a,
    seedYield: 2,
    hardness: 0.4,
    solid: true,
    plantable: false,
  },
  [BlockKind.SUNFLOWER]: {
    id: BlockKind.SUNFLOWER,
    name: 'Sunflower',
    color: 0xf7c744,
    seedYield: 3,
    hardness: 0.35,
    solid: false,
    plantable: false,
  },
  [BlockKind.DEW_FRUIT]: {
    id: BlockKind.DEW_FRUIT,
    name: 'Dew Fruit',
    color: 0x7fe7ff,
    seedYield: 0,
    hardness: 0.5,
    solid: false,
    plantable: false,
    lifeOnHarvest: 8,
  },
  [BlockKind.DEW_CRYSTAL]: {
    id: BlockKind.DEW_CRYSTAL,
    name: 'Dew Crystal',
    color: 0x7fe7ff,
    seedYield: 5,
    hardness: 1.5,
    solid: true,
    plantable: false,
    lifeOnMine: 10,
  },
  [BlockKind.CLOUD]: {
    id: BlockKind.CLOUD,
    name: 'Cloud',
    color: 0xf2fbff,
    seedYield: 1,
    hardness: 0.35,
    solid: true,
    plantable: false,
  },
  [BlockKind.SKY_ROOT]: {
    id: BlockKind.SKY_ROOT,
    name: 'Sky Root',
    color: 0x5b3b26,
    seedYield: 1,
    hardness: 0.7,
    solid: true,
    plantable: false,
  },
};

// Kinds drawn as decor rather than a solid cube: the sunflower, the fruit bush
// and the crystal clusters.
export const DECOR_KINDS = new Set([
  BlockKind.SUNFLOWER,
  BlockKind.DEW_FRUIT,
  BlockKind.DEW_CRYSTAL,
]);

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
