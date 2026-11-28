// All tuning numbers for Kebun Langit live here so the feel of the game is one file.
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
    extent: 27,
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
    startTime: 0.018, // golden hour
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
    sensitivity: 0.0022,
    fov: 75,
    spawnXZ: [3, 3],
    killY: -30,
  },

  title: {
    orbitRadius: 47,
    orbitHeight: 26,
    orbitSpeed: 0.035,
    lookAtY: 12,
  },

  render: {
    shadowMapSize: 2048,
    shadowExtent: 42,
    maxPixelRatio: 2,
  },
};
