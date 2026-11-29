// Seeded deterministic random numbers for Azura Bay.
// Every random choice in the game comes from a mulberry32 stream seeded once,
// so a run with the same seed and the same inputs plays identically.
// No Math.random anywhere in the game logic.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A small helper object: one stream per subsystem, all derived from one seed.
export function makeRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    range(min, max) { return min + (max - min) * next(); },
    int(min, max) { return Math.floor(min + (max - min + 1) * next()); },
    pick(arr) { return arr[Math.floor(next() * arr.length)]; },
    chance(p) { return next() < p; },
    // A child stream for a subsystem, so its draws do not disturb the parent.
    fork(salt) { return makeRng((seed ^ Math.imul(salt, 0x9E3779B1)) >>> 0); },
  };
}

// Deterministic 1D value noise (for water shimmer / neon flicker phase).
export function hash1(n) {
  let h = (n | 0) * 374761393 + 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}
