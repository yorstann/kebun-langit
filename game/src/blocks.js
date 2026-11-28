// The ten block kinds of Kebun Langit: colours, what they yield, how long they take.

export const BLOCK = {
  AIR: 0,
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

export const BLOCKS = [
  {
    id: BLOCK.SKY_GRASS,
    key: 'skyGrass',
    name: 'Sky Grass',
    color: 0x6abe30,
    topColor: 0x86dc4c,
    mineTime: 0.6,
    solid: true,
    plantable: true,
    drop: { block: 1, seeds: 1 },
  },
  {
    id: BLOCK.SOIL,
    key: 'soil',
    name: 'Soil',
    color: 0x7a5230,
    topColor: 0x8d6039,
    mineTime: 0.6,
    solid: true,
    plantable: true,
    drop: { block: 1, seeds: 1 },
  },
  {
    id: BLOCK.CLOUD_STONE,
    key: 'cloudStone',
    name: 'Cloud Stone',
    color: 0xb3c2d4,
    topColor: 0xc6d4e3,
    mineTime: 0.9,
    solid: true,
    drop: { block: 1, seeds: 1 },
  },
  {
    id: BLOCK.SKY_WOOD,
    key: 'skyWood',
    name: 'Sky Wood',
    color: 0xa9743f,
    topColor: 0xc08a52,
    mineTime: 0.75,
    solid: true,
    drop: { block: 1, seeds: 2 },
  },
  {
    id: BLOCK.LEAVES,
    key: 'leaves',
    name: 'Leaves',
    color: 0x5cb336,
    topColor: 0x77d247,
    mineTime: 0.35,
    solid: true,
    drop: { block: 1, seeds: 2 },
  },
  {
    id: BLOCK.SUNFLOWER,
    key: 'sunflower',
    name: 'Sunflower',
    color: 0xffcf4a,
    topColor: 0xffe07a,
    mineTime: 0.3,
    solid: false,
    drop: { seeds: 3 },
  },
  {
    id: BLOCK.DEW_FRUIT,
    key: 'dewFruit',
    name: 'Dew Fruit',
    color: 0x7fe7ff,
    topColor: 0xa9f2ff,
    mineTime: 0.4,
    solid: false,
    drop: { fruit: 1 },
    life: 8,
  },
  {
    id: BLOCK.DEW_CRYSTAL,
    key: 'dewCrystal',
    name: 'Dew Crystal',
    color: 0x62d8f0,
    topColor: 0x9df2ff,
    mineTime: 1.5,
    solid: true,
    drop: { seeds: 5, life: 10 },
    life: -5,
  },
  {
    id: BLOCK.CLOUD,
    key: 'cloud',
    name: 'Cloud',
    color: 0xffffff,
    topColor: 0xffffff,
    mineTime: 0.4,
    solid: true,
    drop: { block: 1, seeds: 1 },
  },
  {
    id: BLOCK.SKY_ROOT,
    key: 'skyRoot',
    name: 'Sky Root',
    color: 0x6b5370,
    topColor: 0x7d6182,
    mineTime: 0.85,
    solid: true,
    drop: { block: 1, seeds: 1 },
  },
];

const TABLE = [];
for (const block of BLOCKS) TABLE[block.id] = block;

export function blockInfo(id) {
  return TABLE[id] || null;
}

export function blockColor(id) {
  const block = TABLE[id];
  return block ? block.color : 0xff00ff;
}

export function blockTopColor(id) {
  const block = TABLE[id];
  return block ? block.topColor : 0xff00ff;
}

// Flowers and fruit bushes are props: you can walk through them, and they are never culled.
export function isProp(id) {
  return id === BLOCK.SUNFLOWER || id === BLOCK.DEW_FRUIT;
}

export function isSolidId(id) {
  return id !== BLOCK.AIR && !isProp(id);
}

export function isPlantable(id) {
  const block = TABLE[id];
  return Boolean(block && block.plantable);
}
