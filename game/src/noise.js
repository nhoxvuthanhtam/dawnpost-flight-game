// Deterministic randomness and value noise: the archipelago is generated from a
// seed, so every player flies over the same islands and the staged screenshot
// scenes always frame the same coast.

/** A small fast seeded generator (mulberry32): same seed, same stream, everywhere. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A 2D value-noise field on a hashed lattice, with smooth (smootherstep) blending. */
export function createNoise2D(seed) {
  const rand = createRandom(seed);
  const perm = new Uint8Array(512);
  const values = new Float32Array(256);
  const order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
  }
  for (let i = 0; i < 256; i += 1) {
    perm[i] = order[i];
    perm[i + 256] = order[i];
    values[i] = rand() * 2 - 1;
  }
  function lattice(ix, iz) {
    return values[perm[(perm[ix & 255] + iz) & 255]];
  }
  function fade(t) {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }
  /** Noise at a point, roughly in [-1, 1]. */
  function noise(x, z) {
    const ix = Math.floor(x); const iz = Math.floor(z);
    const fx = x - ix; const fz = z - iz;
    const u = fade(fx); const v = fade(fz);
    const a = lattice(ix, iz);
    const b = lattice(ix + 1, iz);
    const c = lattice(ix, iz + 1);
    const d = lattice(ix + 1, iz + 1);
    const top = a + (b - a) * u;
    const bottom = c + (d - c) * u;
    return top + (bottom - top) * v;
  }
  /** Fractal sum of octaves; amplitude halves as frequency doubles. */
  function fbm(x, z, octaves) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i += 1) {
      sum += amp * noise(x * freq, z * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }
  return { noise, fbm };
}
