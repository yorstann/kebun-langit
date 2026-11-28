// All tuning numbers for Kebun Langit live here so the feel of the game is one file.
// The design's numbers are repeated verbatim where they are fixed by the rules; the rest
// are feel knobs kept beside them.
export const CONFIG = {
  world: {
    // 48 blocks at the widest (2 × the rim radius including the wobble).
    rimRadius: 21.6,
    rimWobble: [2.4, 1.6, 1.0],
    baseY: 15,
    dome: 2.6,
    surfaceNoise: 1.4,
    minDepth: 2,
    maxDepth: 10,
    soilMin: 2,
    soilMax: 3,
    chunkSize: 16,
    // The generation box is grown from the rim harmonics (see World.extent), so the wobble
    // can never be cut off into a straight edge; this is only the padding past the widest rim.
    edgeMargin: 2,
    minY: -8,
    maxY: 48,
    features: {
      sunflowers: 6,
      dewBushes: 4,
      dewCrystals: 3,
      cloudPatches: 3,
    },
  },

  sky: {
    dayLength: 180, // seconds for a full day cycle
    // Sun angle at boot, in radians. sin(0.16) ≈ 0.16 puts the sun low in the sky, so every
    // run opens at golden hour and the day cycle carries on from there.
    startAngle: 0.16,
    sunDistance: 140,
    starCount: 900,
    cloudCount: 18,
    fogNear: 75,
    fogFar: 320,
  },

  player: {
    height: 1.78,
    radius: 0.3,
    eyeHeight: 1.62,
    walkSpeed: 4.6,
    sprintSpeed: 7.4,
    accel: 14,
    gravity: 28,
    jumpSpeed: 8.4,
    jumpBuffer: 0.14, // press slightly before landing and the jump still fires
    coyoteTime: 0.1, // step off an edge and still get one jump
    sensitivity: 0.0022,
    fov: 75,
    spawnXZ: [3, 3],
    killY: -30,
  },

  // The island's Life meter. Mining drains it, planting restores it.
  life: {
    start: 80,
    max: 100,
    mineCost: 2, // per block
    crystalCost: 5, // Dew Crystal costs more
    plantGain: 5,
    fruitGain: 8,
    warningAt: 30, // below this the HUD warns and the island is in trouble
    lowAt: 55, // amber bar from here down
  },

  mining: {
    reach: 5, // blocks
    crackStages: 4,
  },

  // A planted seed ticks every 2 s and matures at 30 s.
  growth: {
    tick: 2,
    stageAt: [0, 10, 20, 30], // sapling, sprout, plant, mature
    forms: [
      { key: 'flowers', weight: 0.5, minBlocks: 1, maxBlocks: 3 },
      { key: 'tree', weight: 0.3, minBlocks: 6, maxBlocks: 10 },
      { key: 'bush', weight: 0.2, minBlocks: 1, maxBlocks: 1 },
    ],
    fruitRegrow: 30, // a harvested Dew Fruit bush returns after 30 s
  },

  island: {
    goalPercent: 120,
  },

  inventory: {
    startSeeds: 0,
  },

  title: {
    orbitRadius: 39,
    orbitHeight: 21,
    orbitSpeed: 0.035,
    lookAtY: 12.5,
  },

  render: {
    shadowMapSize: 2048,
    shadowExtent: 42,
    maxPixelRatio: 2,
    sparkleCount: 320,
  },
};
