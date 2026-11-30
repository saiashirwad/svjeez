import { linear, path, rect, shape } from "svjeez";
import type { Color } from "svjeez";
import { hash, n1 } from "./hash.ts";

/**
 * The cloth of a rug and its fringe: the body is (x, y, w, h); knotted fringe hangs off the left and right ends.
 * Returns the fringe, the dyed ground with its faint warp and weft threads, and a darker selvedge line; the
 * embroidery goes on top. Everything outside the body and fringe stays transparent.
 */
export const rugBody = (
  x: number,
  y: number,
  w: number,
  h: number,
  ground: Color,
  thread: Color,
  seed: number,
) => {
  let strands = "";
  let strandsLight = "";
  let knots = "";

  for (let row = 0; y + 4 + row * 6 < y + h - 3; row++) {
    const sy = y + 4 + row * 6;

    for (const [edge, out] of [
      [x, -1],
      [x + w, 1],
    ] as const) {
      const length = 44 + hash(seed, row, out) * 22;
      const bow = (hash(seed, row, out, 2) - 0.5) * 10;
      const d = `M${n1(edge - out * 2)} ${n1(sy)}Q${n1(edge + out * length * 0.5)} ${n1(sy + bow)} ${n1(edge + out * length)} ${n1(sy + bow * 2)}`;

      if (hash(seed, row, out, 3) < 0.6) {
        strands += d;
      } else {
        strandsLight += d;
      }
      knots += `M${n1(edge + out * 7)} ${n1(sy - 2.6)}v5.2`;
    }
  }

  // Warp (vertical) and weft (horizontal) threads, every 5 units, each a hair lighter or darker than the ground.
  let warp = "";
  let weft = "";

  for (let i = 5; i < w - 3; i += 5) {
    warp += `M${n1(x + i)} ${n1(y)}v${n1(h)}`;
  }
  for (let i = 5; i < h - 3; i += 5) {
    weft += `M${n1(x)} ${n1(y + i)}h${n1(w)}`;
  }

  return [
    shape({
      geometry: path.parse(strands),
      stroke: { paint: "#e9dcc0", width: 2.4, cap: "round" },
    }),
    shape({
      geometry: path.parse(strandsLight),
      stroke: { paint: "#cdbb92", width: 2.2, cap: "round" },
    }),
    shape({ geometry: path.parse(knots), stroke: { paint: "#a08f66", width: 2.6 } }),
    shape({ geometry: rect(w, h), fill: ground, offset: [x, y] }),
    shape({ geometry: path.parse(warp), stroke: { paint: thread, width: 1.1 }, opacity: 0.22 }),
    shape({ geometry: path.parse(weft), stroke: { paint: "#000000", width: 1.1 }, opacity: 0.12 }),
    // Wear toward the ends and edges: the dye is a little deeper there.
    shape({
      geometry: rect(w, h),
      fill: linear({
        angle: 0,
        stops: [
          [0, "#00000066"],
          [0.06, "#00000000"],
          [0.94, "#00000000"],
          [1, "#00000066"],
        ],
      }),
      offset: [x, y],
    }),
    shape({
      geometry: rect(w, h),
      fill: linear({
        angle: 90,
        stops: [
          [0, "#00000055"],
          [0.05, "#00000000"],
          [0.95, "#00000000"],
          [1, "#00000055"],
        ],
      }),
      offset: [x, y],
    }),
  ];
};
