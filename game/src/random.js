// Seeded randomness for the island: one seed reproduces one garden exactly.

export class Rng {
  constructor(seed) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  // mulberry32 — small, fast and good enough for terrain.
  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  float(min = 0, max = 1) {
    return min + this.next() * (max - min);
  }

  int(n) {
    return Math.floor(this.next() * n);
  }

  range(min, max) {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  pick(list) {
    return list[this.int(list.length)];
  }

  chance(p) {
    return this.next() < p;
  }
}

// Stable per-position hash in 0..1, used for block colour grain and detail.
export function hash2(x, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Smooth 2D value noise in 0..1 over a random lattice.
export function makeNoise2D(rng) {
  const seed = Math.floor(rng.next() * 0x7fffffff);
  const smooth = (t) => t * t * (3 - 2 * t);
  const lattice = (x, z) => hash2(x, z, seed);
  return function noise(x, z) {
    const x0 = Math.floor(x);
    const z0 = Math.floor(z);
    const fx = smooth(x - x0);
    const fz = smooth(z - z0);
    const a = lattice(x0, z0);
    const b = lattice(x0 + 1, z0);
    const c = lattice(x0, z0 + 1);
    const d = lattice(x0 + 1, z0 + 1);
    const top = a + (b - a) * fx;
    const bottom = c + (d - c) * fx;
    return top + (bottom - top) * fz;
  };
}

// ?seed=N pins the island; otherwise a fresh seed every run.
export function seedFromUrl() {
  const raw = new URLSearchParams(window.location.search).get('seed');
  if (raw !== null && raw !== '' && Number.isFinite(Number(raw))) {
    return Number(raw) >>> 0;
  }
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}
