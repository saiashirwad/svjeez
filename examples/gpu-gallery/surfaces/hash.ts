// Deterministic hash of integers to [0, 1): a plank, tile or stitch always draws the same, wherever it is repeated.
export const hash = (...ints: Array<number>): number => {
  let h = 2_166_136_261;

  for (const n of ints) {
    h = Math.imul(h ^ (n | 0), 16_777_619);
    h ^= h >>> 15;
    h = Math.imul(h, 2_246_822_507);
    h ^= h >>> 13;
  }

  return ((h >>> 0) % 100_000) / 100_000;
};

/** Number text for path data: one decimal keeps big textures small. */
export const n1 = (n: number): string => String(Math.round(n * 10) / 10);
