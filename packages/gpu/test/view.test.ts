import { describe, expect, test } from "bun:test";
import { budget, bucket, panelWindow, tileSize, uvAt, visibleOf } from "../src/view.ts";
import type { Mat4, Seen } from "../src/view.ts";

/** WebGPU perspective (depth 0 to 1), 90 degrees high, looking down -z from the origin. */
const NEAR = 0.1;
const FAR = 100;
const perspective = (aspect: number): Mat4 => [
  1 / aspect,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  FAR / (NEAR - FAR),
  -1,
  0,
  0,
  (NEAR * FAR) / (NEAR - FAR),
  0,
];
const translation = (x: number, y: number, z: number): Mat4 => [
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  0,
  1,
  0,
  x,
  y,
  z,
  1,
];
/** Lies face up on y = height: the quad's +y turns to -z. */
const floor = (height: number): Mat4 => [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, height, 0, 1];

const camera = perspective(1);
const viewport = [200, 200] as const;

describe("visibleOf", () => {
  test("a quad facing the camera, all in view", () => {
    const seen = visibleOf({ model: translation(0, 0, -2), size: [1, 1] }, camera, viewport);

    expect(seen?.bounds).toEqual([0, 0, 1, 1]);
    expect(seen?.poly).toHaveLength(4);
    expect(seen?.depth).toBeCloseTo(2);
    // half a unit at depth 2 under a 90 degree view spans a quarter of the viewport's half: 50 px per unit
    expect(seen?.centroid[0]).toBeCloseTo(50);
    expect(seen?.centroid[1]).toBeCloseTo(50);
    expect(seen?.screenArea).toBeCloseTo(2500);
    expect(seen?.uvArea).toBeCloseTo(1);
  });

  test("clips to the frustum: half a quad past the right edge", () => {
    // the right edge of the view at depth 2 is x = 2; this quad spans x 1.5 to 2.5
    const seen = visibleOf({ model: translation(2, 0, -2), size: [1, 1] }, camera, viewport);

    expect(seen?.bounds[0]).toBeCloseTo(0);
    expect(seen?.bounds[2]).toBeCloseTo(0.5);
    expect(seen?.uvArea).toBeCloseTo(0.5);
  });

  test("nothing behind the camera or outside the view", () => {
    expect(
      visibleOf({ model: translation(0, 0, 2), size: [1, 1] }, camera, viewport),
    ).toBeUndefined();
    expect(
      visibleOf({ model: translation(10, 0, -2), size: [1, 1] }, camera, viewport),
    ).toBeUndefined();
  });

  test("a floor under the camera is cut at the near plane and is densest there", () => {
    const seen = visibleOf({ model: floor(-1), size: [20, 20] }, camera, viewport);

    expect(seen).toBeDefined();
    expect(seen?.depth).toBeCloseTo(1, 1);
    expect(seen?.nearest[0]).toBeGreaterThan(seen?.centroid[0] ?? Infinity);
    // only the half of the floor in front of the camera shows: v from 0 (far end) to 0.5
    expect(seen?.bounds[3]).toBeLessThanOrEqual(0.5 + 1e-9);
  });
});

const seenOf = (overrides: Partial<Seen>): Seen => ({
  poly: [],
  bounds: [0, 0, 1, 1],
  screenArea: 2500,
  uvArea: 1,
  centroid: [50, 50],
  nearest: [50, 50],
  depth: 1,
  ...overrides,
});

describe("uvAt", () => {
  // a unit quad at depth 2 spans 50 px per unit around the centre: screen 75 to 125 on both axes
  const facing = { model: translation(0, 0, -2), size: [1, 1] } as const;

  test("the point under the pointer, from the top-left corner, and its depth", () => {
    expect(uvAt(facing, camera, viewport, [100, 100])).toEqual({ uv: [0.5, 0.5], depth: 2 });
    const corner = uvAt(facing, camera, viewport, [75, 75]);
    expect(corner?.uv[0]).toBeCloseTo(0);
    expect(corner?.uv[1]).toBeCloseTo(0);
    const off = uvAt(facing, camera, viewport, [110, 90]);
    expect(off?.uv[0]).toBeCloseTo(0.7);
    expect(off?.uv[1]).toBeCloseTo(0.3);
  });

  test("undefined off the quad or behind the camera", () => {
    expect(uvAt(facing, camera, viewport, [10, 10])).toBeUndefined();
    expect(
      uvAt({ model: translation(0, 0, 2), size: [1, 1] }, camera, viewport, [100, 100]),
    ).toBeUndefined();
  });

  test("a floor seen in perspective: the pointer's ray meets it where it lands", () => {
    // 50 px below the centre the ray drops 1 in 2, so it meets y = -1 at depth 2: the far edge of a 4 x 4 floor
    const quad = { model: floor(-1), size: [4, 4] } as const;
    const far = uvAt(quad, camera, viewport, [100, 150]);
    expect(far?.uv[0]).toBeCloseTo(0.5);
    expect(far?.uv[1]).toBeCloseTo(0);
    expect(far?.depth).toBeCloseTo(2);
    // nearer the horizon it lands past the far edge
    expect(uvAt(quad, camera, viewport, [100, 140])).toBeUndefined();
    // lower, nearer: 100 px below lands at depth 1, a quarter in from the far edge
    expect(uvAt(quad, camera, viewport, [100, 200])?.uv[1]).toBeCloseTo(0.25);
  });
});

describe("panelWindow", () => {
  test("whole panel at screen density at its centroid", () => {
    expect(panelWindow(seenOf({}), viewport, 1, 8192)).toEqual({
      window: [0, 0, 1, 1],
      size: [50, 50],
    });
  });

  test("a visible part, padded, and quality scales it", () => {
    const { window, size } = panelWindow(
      seenOf({
        bounds: [0.2, 0.4, 0.6, 0.8],
        uvArea: 0.16,
        screenArea: 0.16 * 1e6,
        centroid: [1000, 1000],
      }),
      [1000, 1000],
      0.5,
      8192,
    );

    expect(window[0]).toBeCloseTo(0.19);
    expect(window[2]).toBeCloseTo(0.42);
    // 0.42 of 1000 px at half quality
    expect(size[0]).toBeWithin(210, 212);
    expect(size[1]).toBeWithin(210, 212);
  });

  test("a grazing panel gets no more texels than 1.25x the pixels it covers", () => {
    const { size } = panelWindow(
      seenOf({ centroid: [4000, 400], screenArea: 10_000 }),
      viewport,
      1,
      8192,
    );

    expect(size[0] / size[1]).toBeCloseTo(10, 0);
    expect(size[0] * size[1]).toBeLessThanOrEqual(1.25 * 10_000 * 1.05);
  });

  test("at least 16 and at most the device's limit", () => {
    expect(
      panelWindow(seenOf({ centroid: [1, 1], screenArea: 1 }), viewport, 1, 8192).size,
    ).toEqual([16, 16]);
    expect(
      panelWindow(seenOf({ centroid: [1e6, 1e6], screenArea: 1e12 }), [1e6, 1e6], 1, 8192).size,
    ).toEqual([8192, 8192]);
  });
});

test("bucket rounds an allocation up to 256s, within the limit", () => {
  expect(bucket([300, 20], 8192)).toEqual([512, 256]);
  expect(bucket([256, 9000], 8192)).toEqual([256, 8192]);
});

describe("tileSize", () => {
  test("one repeat at the nearest point's density, as a power of two", () => {
    // 1000 px per uv on a 10 unit quad: 100 px per unit, so a 5 unit tile wants 500 texels
    expect(tileSize(seenOf({ nearest: [1000, 1000] }), [10, 10], [5, 5], 1, 1, 8192)).toEqual([
      512, 512,
    ]);
  });

  test("a foreshortened axis does not lower it", () => {
    expect(tileSize(seenOf({ nearest: [1000, 10] }), [10, 10], [5, 5], 1, 1, 8192)).toEqual([
      512, 512,
    ]);
  });

  test("quality, the 128 floor, the 4096 ceiling and the scene's aspect", () => {
    expect(tileSize(seenOf({ nearest: [1000, 1000] }), [10, 10], [5, 5], 1, 0.3, 8192)).toEqual([
      128, 128,
    ]);
    expect(tileSize(seenOf({ nearest: [1, 1] }), [10, 10], [5, 5], 1, 1, 8192)).toEqual([128, 128]);
    expect(tileSize(seenOf({ nearest: [1e6, 1e6] }), [10, 10], [5, 5], 1, 1, 8192)).toEqual([
      4096, 4096,
    ]);
    expect(tileSize(seenOf({ nearest: [2000, 1000] }), [10, 10], [10, 5], 2, 1, 8192)).toEqual([
      2048, 1024,
    ]);
  });
});

const textures = () => [
  { quality: 1, cost: 4, stats: { visible: true, distance: 1 } },
  { quality: 1, cost: 4, stats: { visible: true, distance: 5 } },
  { quality: 1, cost: 4, stats: { visible: false, distance: Infinity } },
];

describe("budget", () => {
  test("over budget coarsens the farthest visible texture and returns the total", () => {
    const all = textures();

    expect(budget(all, { ms: 8 })).toBe(12);
    expect(all.map((texture) => texture.quality)).toEqual([1, 0.9, 1]);
  });

  test("a texture already at 0.3 is skipped for the next farthest", () => {
    const all = textures();
    all[1]!.quality = 0.3;
    budget(all, { ms: 8 });

    expect(all.map((texture) => texture.quality)).toEqual([0.9, 0.3, 1]);
  });

  test("well under budget sharpens the nearest coarse texture, up to 1", () => {
    const all = textures();
    all[0]!.quality = 0.5;
    all[1]!.quality = 0.5;
    budget(all, { ms: 100 });

    expect(all.map((texture) => texture.quality)).toEqual([0.525, 0.5, 1]);
  });

  test("near the budget leaves quality alone", () => {
    const all = textures();
    all[1]!.quality = 0.5;
    budget(all, { ms: 14 });

    expect(all.map((texture) => texture.quality)).toEqual([1, 0.5, 1]);
  });
});
