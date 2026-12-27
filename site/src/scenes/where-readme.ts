import { circle, ease, group, polygon, rect, scene, shape, track } from "svjeez";
import type { Paint, Vec } from "svjeez";
import { pattern } from "svjeez/fx";

import { theme } from "../../../examples/theme";
import { chrome, skeleton } from "./kit";

const SIZE: Vec = [328, 264];
const D = 6;
const TICK = 0.25;
const COLS = 22;
const ROWS = 5;
const CELL = 12;

/** How many dots column `c` lights at `t`: 2.6 ± 1.9 rounds to one at least and ROWS at most. */
const level = (c: number, t: number) => {
  const turn = (2 * Math.PI * t) / D;

  return Math.round(2.6 + 1.9 * Math.sin(c * 0.5 - turn) * Math.sin(c * 0.17 + turn));
};

/** One outline around every dot lit at `t`, with a stair for each column. */
const lit = (t: number) =>
  polygon([
    [0, ROWS * CELL],
    ...Array.from({ length: COLS }, (_, c): Array<Vec> => {
      const y = (ROWS - level(c, t)) * CELL;

      return [
        [c * CELL, y],
        [(c + 1) * CELL, y],
      ];
    }).flat(),
    [COLS * CELL, ROWS * CELL],
  ]);

/** The two sines turn once in D and their product twice, so half of D holds the whole wave. */
const wave = track(
  Array.from({ length: D / 2 / TICK }, (_, i) => [i * TICK, lit(i * TICK), ease.hold] as const),
).loop(D / 2);

const dots = (fill: Paint) =>
  pattern({
    size: [CELL, CELL],
    tile: shape({ geometry: circle(3.4), at: [CELL / 2, CELL / 2], fill }),
  });

export default scene(
  {
    size: SIZE,
    duration: D,
    title: "In a README",
    desc: "A README page with a heading, text and an animated dot-matrix image in the middle of it.",
    theme,
    still: 2,
  },
  () => [
    chrome(SIZE, "README.md", { bar: 36 }),
    shape({ geometry: rect(96, 13, { radius: 6.5 }), at: [24, 58], fill: theme.text }),
    skeleton({ at: [24, 90], widths: [276, 250, 190] }),
    shape({
      geometry: rect(280, 86, { radius: 9 }),
      at: [24, 146],
      fill: theme.surface,
      stroke: { paint: theme.raised, width: 1 },
    }),
    group({ at: [32, 160] }, [
      shape({ geometry: rect(COLS * CELL, ROWS * CELL), fill: dots(theme.raised) }),
      shape({ geometry: wave, fill: dots(theme.green) }),
    ]),
    skeleton({ at: [24, 248], widths: [220] }),
  ],
);
