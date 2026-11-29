import { describe, expect, test } from "bun:test";
import { fromImage, subjectOf } from "./fromImage.ts";
import type { Pattern } from "./patterns.ts";

/** A 40x40 picture: a red disc on white, and the mask that picks out the disc. */
const disc = () => {
  const data = new Uint8ClampedArray(40 * 40 * 4).fill(255);
  const mask = new Uint8Array(40 * 40);
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      if (Math.hypot(x - 19.5, y - 19.5) < 12) {
        data.set([200, 40, 70, 255], 4 * (y * 40 + x));
        mask[y * 40 + x] = 1;
      }
    }
  }
  return { pixels: { width: 40, height: 40, data }, mask };
};

/** The area a pattern's patches cover, in card pixels squared (holes taken out). */
const covered = (pattern: Pattern) =>
  [...pattern.hero, ...pattern.fine].reduce(
    (sum, p) =>
      sum +
      p.rings.reduce((s, ring, i) => {
        const area =
          Math.abs(
            ring.reduce(
              (t, [x, y], k) =>
                t + x * ring[(k + 1) % ring.length]![1] - ring[(k + 1) % ring.length]![0] * y,
              0,
            ),
          ) / 2;
        return s + (i === 0 ? area : -area);
      }, 0),
    0,
  );
const silksOf = (pattern: Pattern) =>
  new Set([...pattern.hero, ...pattern.fine].map((p) => p.silk));
const inField = (pattern: Pattern) =>
  [...pattern.hero, ...pattern.fine]
    .flatMap((p) => p.rings.flat())
    .every(([x, y]) => x >= 70 && x <= 650 && y >= 120 && y <= 630);

describe("fromImage without a mask", () => {
  const { pixels } = disc();
  const pattern = fromImage(pixels);

  test("everything is stitched: the disc in one silk, the page around it in another", () => {
    expect(silksOf(pattern).size).toBe(2);
    expect(covered(pattern)).toBeGreaterThan(0.8 * 510 * 510);
  });

  test("every outline stays inside the card's field", () => {
    expect(inField(pattern)).toBe(true);
  });

  test("the same picture gives the same pattern", () => {
    expect(fromImage(disc().pixels)).toEqual(pattern);
  });

  test("a mask that finds nothing is no mask", () => {
    expect(fromImage(pixels, new Uint8Array(40 * 40))).toEqual(pattern);
  });
});

describe("fromImage with a subject mask", () => {
  const { pixels, mask } = disc();
  const pattern = fromImage(pixels, mask);

  test("only the subject is stitched, in a single silk, and it fills the field", () => {
    expect(silksOf(pattern).size).toBe(1);
    expect(covered(pattern)).toBeLessThan(1.1 * Math.PI * 255 ** 2);
    expect(covered(pattern)).toBeGreaterThan(0.6 * Math.PI * 255 ** 2);
    expect(inField(pattern)).toBe(true);
  });

  test("what the mask leaves out stays bare, even inside the subject", () => {
    const holed = Uint8Array.from(mask);
    for (let y = 16; y < 24; y++) {
      for (let x = 16; x < 24; x++) {
        holed[y * 40 + x] = 0;
      }
    }
    expect(covered(fromImage(pixels, holed))).toBeLessThan(0.95 * covered(pattern));
  });

  test("a flat graphic has no lines", () => {
    expect(pattern.lines ?? []).toEqual([]);
  });

  test("the same picture and mask give the same pattern", () => {
    expect(fromImage(pixels, mask)).toEqual(pattern);
  });
});

describe("subjectOf", () => {
  test("a plain background reached from the border is left out, and the disc kept", () => {
    const { pixels, mask } = disc();
    expect(subjectOf(pixels)).toEqual(mask);
  });

  test("the background's colour inside the subject, walled off from the border, stays stitched", () => {
    const { pixels } = disc();
    const data = Uint8ClampedArray.from(pixels.data);
    // A white dot in the middle of the red disc.
    data.set([255, 255, 255, 255], (20 * 40 + 20) * 4);
    expect(subjectOf({ ...pixels, data })?.[20 * 40 + 20]).toBe(1);
  });

  test("transparent pixels are background", () => {
    const { pixels, mask } = disc();
    const data = Uint8ClampedArray.from(pixels.data);
    for (let i = 0; i < 40 * 40; i++) {
      if (mask[i] === 0) {
        data.set([0, 0, 0, 0], i * 4);
      }
    }
    expect(subjectOf({ ...pixels, data })).toEqual(mask);
  });

  test("a busy border, as in a photograph, has no background", () => {
    const data = Uint8ClampedArray.from({ length: 40 * 40 * 4 }, (_, k) =>
      k % 4 === 3 ? 255 : (k * 37) % 256,
    );
    expect(subjectOf({ width: 40, height: 40, data })).toBeUndefined();
  });
});

/** A flat logo: a ring in four quadrant colours on white, anti-aliased, and the mask that picks out the ring. */
const ring = () => {
  const size = 64;
  const colours = [
    [66, 133, 244],
    [234, 67, 53],
    [52, 168, 83],
    [251, 188, 5],
  ];
  const data = new Uint8ClampedArray(size * size * 4).fill(255);
  const mask = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sixteen samples a pixel: the share of them on the ring blends its colour over the white.
      const sample = [0, 1, 2, 3].flatMap((i) =>
        [0, 1, 2, 3].map((j) => [x + (i + 0.5) / 4 - 32, y + (j + 0.5) / 4 - 32] as const),
      );
      const on = sample.filter(([u, v]) => Math.hypot(u, v) >= 14 && Math.hypot(u, v) <= 28);
      const colour = colours[(x + 0.5 < 32 ? 0 : 1) + (y + 0.5 < 32 ? 0 : 2)]!;
      const cover = on.length / sample.length;
      colour.forEach((c, k) => {
        data[4 * (y * size + x) + k] = c * cover + 255 * (1 - cover);
      });
      mask[y * size + x] = cover > 0.5 ? 1 : 0;
    }
  }
  return { pixels: { width: size, height: size, data }, mask };
};

describe("a flat logo", () => {
  const { pixels, mask } = ring();

  test("is one patch for each colour, however it is cut out, and no lines", () => {
    const cutOut = fromImage(pixels, mask);
    expect([...cutOut.hero, ...cutOut.fine]).toHaveLength(4);
    expect(silksOf(cutOut).size).toBe(4);
    expect(cutOut.lines ?? []).toEqual([]);
    const whole = fromImage(pixels);
    // The four colours, and the white outside the ring and the white inside it.
    expect([...whole.hero, ...whole.fine]).toHaveLength(6);
    expect(whole.lines ?? []).toEqual([]);
  });

  test("is not split: each patch is a single outline", () => {
    expect(
      [...fromImage(pixels, mask).hero, ...fromImage(pixels, mask).fine].every(
        (p) => p.rings.length === 1,
      ),
    ).toBe(true);
  });
});
