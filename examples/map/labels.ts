import {
  circle,
  ease,
  enter,
  group,
  length,
  path,
  run,
  shape,
  span,
  spline,
  text,
  track,
} from "svjeez";
import type { Color, TextProps, Vec } from "svjeez";

import { MAP, cinzel } from "./kit";
import { PLACES } from "./places";
import type { Place } from "./places";

interface Region {
  readonly name: string;
  readonly size: number;
  /** Points on the curve the letters stand on, which they are centered along. */
  readonly baseline: ReadonlyArray<Vec>;
  /** The space between letters, as a share of their size. */
  readonly tracking: number;
  readonly fill: Color;
  readonly appears: number;
}

const REGIONS: ReadonlyArray<Region> = [
  {
    name: "THE IRON TEETH",
    size: 12,
    baseline: [
      [622.1, 89.3],
      [645.9, 175.1],
      [637.7, 237.6],
    ],
    tracking: 0.19,
    fill: MAP.ink,
    appears: 3,
  },
  {
    name: "ELDERWOOD",
    size: 12,
    baseline: [
      [365.7, 322],
      [423.6, 327.3],
      [486.4, 322],
    ],
    tracking: 0.16,
    fill: MAP.faded,
    appears: 3.2,
  },
  {
    name: "THE ASHLANDS",
    size: 12,
    baseline: [
      [700.9, 201.5],
      [772, 185.7],
      [844.7, 206.9],
    ],
    tracking: 0.38,
    fill: MAP.red,
    appears: 3.4,
  },
  {
    name: "GREY HILLS",
    size: 10,
    baseline: [
      [254, 163.8],
      [304.5, 169.1],
      [352.5, 162],
    ],
    tracking: 0.37,
    fill: MAP.faded,
    appears: 3.5,
  },
  {
    name: "SEA OF WHISPERS",
    size: 17,
    baseline: [
      [319.3, 515],
      [479.8, 527.3],
      [640.5, 513.2],
    ],
    tracking: 0.61,
    fill: MAP.faded,
    appears: 3.6,
  },
  {
    name: "THE GREAT WEST",
    size: 15,
    baseline: [
      [58, 402.3],
      [51.4, 273.3],
      [63.4, 175.2],
    ],
    tracking: 0.51,
    fill: MAP.faded,
    appears: 3.7,
  },
  {
    name: "WESTWOLD",
    size: 9.5,
    baseline: [
      [152.1, 215.6],
      [196.2, 209.7],
      [239.7, 215.7],
    ],
    tracking: 0.44,
    fill: MAP.faded,
    appears: 3.75,
  },
  {
    name: "THE BARROWS",
    size: 9.5,
    baseline: [
      [136.2, 419.3],
      [185.1, 433.4],
      [237.7, 447.4],
    ],
    tracking: 0.36,
    fill: MAP.faded,
    appears: 3.75,
  },
  {
    name: "River Glass",
    size: 8.5,
    baseline: [
      [331.1, 345.7],
      [321.1, 389.6],
      [301.4, 426.1],
    ],
    tracking: 0.19,
    fill: MAP.river,
    appears: 3.8,
  },
];

/** A name along its curve, its letters fading in one after another. */
const region = ({ name, size, baseline, tracking, fill, appears }: Region, intro: boolean) => {
  const curve = spline(baseline);
  const letterSpacing = tracking * size;
  const width = cinzel.measure(name, size, { letterSpacing });

  return text(
    // Not align: "center", which the browser would shift by the space after the last letter.
    { size, fill, letterSpacing, along: curve, start: (1 - width / length(curve)) / 2 },
    intro
      ? Array.from(name, (letter, i) =>
          run({ opacity: track(0).to(1, span(appears + i * 0.04, 0.4)) }, letter),
        )
      : name,
  );
};

const ICONS = {
  town: [
    shape({ geometry: circle(3.6), stroke: { paint: MAP.ink, width: 1 } }),
    shape({ geometry: circle(1.6), fill: MAP.ink }),
  ],
  tower: shape({
    geometry: path.parse("M-3 4V-5H-1.5V-3.5H0V-5H1.5V-6.5H3V-5H4.5V4Z"),
    fill: MAP.ink,
  }),
  port: shape({
    geometry: path.parse("M0 -5V4M-4 1Q0 6 4 1M-2.5 -3H2.5"),
    stroke: { paint: MAP.ink, width: 1.2 },
  }),
};

const NAMES: Record<Place["side"], Pick<TextProps, "at" | "anchor">> = {
  right: { at: [8, 3.5], anchor: "baseline-left" },
  left: { at: [-8, 3.5], anchor: "baseline-right" },
  above: { at: [0, -10], anchor: "baseline" },
  below: { at: [0, 16], anchor: "baseline" },
};

export const labels = (intro: boolean) => [
  REGIONS.map((each) => region(each, intro)),
  Object.values(PLACES).map(({ name, at, side, kind }, i) =>
    group(
      {
        at,
        motion: [
          intro && enter(span(3 + i * 0.12, 0.5), { from: { scale: 0.6 }, curve: ease.pop }),
        ],
      },
      [ICONS[kind], text({ ...NAMES[side], size: 10.5, fill: MAP.ink }, name)],
    ),
  ),
];
