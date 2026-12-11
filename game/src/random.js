// A small seeded random number generator (mulberry32): the same seed gives the same
// pass, the same quest and the same creatures, which is what makes the screenshot
// scenes repeatable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An integer in [0, n) from a random() function. */
export function rollInt(random, n) {
  return Math.floor(random() * n);
}

/** Pick one element of an array. */
export function pick(random, array) {
  return array[rollInt(random, array.length)];
}
