// A small seeded random generator (mulberry32) so terrain, rings and clouds are
// identical on every run with the same seed — screenshots included.
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A deterministic 1-D hash of an integer, for field patches and ridge shapes.
export function hash1(n) {
  let h = (n | 0) * 374761393 + 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

// Smooth interpolation between two values.
export function smoothstep(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

// Value noise over one dimension: hash at integers, smoothly blended.
export function noise1(x) {
  const i = Math.floor(x);
  const f = x - i;
  return hash1(i) * (1 - smoothstep(f)) + hash1(i + 1) * smoothstep(f);
}
