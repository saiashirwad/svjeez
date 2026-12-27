import { circle, enter, group, line, polar, polygon, rect, shape, span, text } from "svjeez";
import type { Vec } from "svjeez";
import { brush } from "svjeez/draw";

import { reveal } from "./ink";
import { MAP, uncial } from "./kit";

/** A compass star with four points, the first `turn` degrees from north. */
const star = (reach: number, waist: number, turn: number) =>
  polygon(Array.from({ length: 8 }, (_, i) => polar(i % 2 ? waist : reach, turn - 90 + i * 45)));

const compass = (intro: boolean) =>
  group(
    {
      at: [886, 462],
      motion: [intro && enter(span(0.6, 1.4), { from: { rotate: -90, scale: 0.4 } })],
    },
    [
      shape({ geometry: circle(34), stroke: { paint: MAP.ink, width: 0.8 } }),
      shape({ geometry: circle(30), stroke: { paint: MAP.ink, width: 0.5, dash: [1.5, 3] } }),
      shape({ geometry: star(26, 4, 45), fill: MAP.faded, opacity: 0.5 }),
      shape({
        geometry: star(40, 6, 0),
        fill: MAP.land,
        stroke: { paint: MAP.ink, width: 0.9, join: "round" },
      }),
      shape({ geometry: polygon([0, -40], [6, -6], [0, 0]), fill: MAP.red }),
      text({ size: 13, at: [0, -45], anchor: "baseline", fill: MAP.ink }, "N"),
    ],
  );

const TITLE = "The Western Reaches";

const RULE: ReadonlyArray<Vec> = [
  [48, 88],
  [48 + uncial.measure(TITLE, 32), 88],
];

const cartouche = (intro: boolean) =>
  group({ motion: [intro && enter(span(0.2, 0.6), { from: { offset: [0, -8] } })] }, [
    text({ font: "title", size: 32, at: [48, 76], fill: MAP.ink }, TITLE),
    shape({
      geometry: brush(RULE, [0.1, 0.5, 1.1, 1.9, 1.8, 1.7, 1.2, 0.4, 0.1]),
      fill: MAP.red,
      mask: intro && reveal(line(RULE), span(1, 0.8)),
    }),
    text({ size: 13, at: [48, 112], fill: MAP.faded }, "The road to Mount Cinder"),
  ]);

const scaleBar = (intro: boolean) =>
  group({ at: [190, 496], motion: [intro && enter(span(0.8, 0.6))] }, [
    [0, 1, 2, 3].map((i) =>
      shape({
        geometry: rect(30, 5),
        at: [i * 30, 0],
        fill: i % 2 ? MAP.land : MAP.ink,
        stroke: { paint: MAP.ink, width: 0.8 },
      }),
    ),
    [0, 50, 100].map((leagues, i) =>
      text({ size: 11, at: [i * 60, 16], anchor: "baseline", fill: MAP.ink }, String(leagues)),
    ),
    text({ size: 11, at: [60, -6], anchor: "baseline", fill: MAP.ink }, "Leagues"),
  ]);

export const chrome = (intro: boolean) => [compass(intro), cartouche(intro), scaleBar(intro)];
