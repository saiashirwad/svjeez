import {
  along,
  enter,
  group,
  length,
  line,
  merge,
  moved,
  path,
  pointAt,
  polar,
  polygon,
  random,
  shape,
  span,
  spline,
} from "svjeez";
import type { Vec } from "svjeez";
import { brush } from "svjeez/draw";

import { pen, reveal } from "./ink";
import { MAP } from "./kit";
import { CINDER } from "./places";

interface Shore {
  readonly at: Vec;
  readonly radius: Vec;
  readonly seed: number;
  readonly rough?: number;
  readonly count?: number;
}

/** A coastline: an ellipse pushed in and out by waves, from two around the whole shore to seventeen. */
const shore = ({ at: [cx, cy], radius: [rx, ry], seed, rough = 1, count = 96 }: Shore) => {
  const next = random(seed);

  const waves = [2, 3, 4, 5, 7, 9, 13, 17].map((turns) => ({
    turns,
    height: (0.12 / Math.sqrt(turns)) * rough * (0.5 + next()),
    phase: next() * Math.PI * 2,
  }));

  return spline(
    Array.from({ length: count }, (_, i): Vec => {
      const angle = (i / count) * Math.PI * 2;

      const reach = waves.reduce(
        (sum, { turns, height, phase }) => sum + height * Math.sin(turns * angle + phase),
        1,
      );

      return [cx + rx * reach * Math.cos(angle), cy + ry * reach * Math.sin(angle)];
    }),
    { closed: true },
  );
};

const LAND = merge(
  shore({ at: [494, 256], radius: [380, 180], seed: 7 }),
  shore({ at: [86, 432], radius: [44, 24], seed: 3, rough: 1.4, count: 28 }),
  shore({ at: [64, 140], radius: [26, 16], seed: 11, rough: 1.4, count: 24 }),
  shore({ at: [912, 80.6], radius: [20, 30], seed: 5, rough: 1.6, count: 24 }),
);

/** Rings in the water around the land, widest first, each covered up to the next. */
const RIPPLES = [
  { width: 26, paint: MAP.faded, opacity: 0.18 },
  { width: 21, paint: MAP.sea, opacity: 1 },
  { width: 13, paint: MAP.faded, opacity: 0.35 },
  { width: 9, paint: MAP.sea, opacity: 1 },
];

/**
 * The coast is drawn with a flat nib held at 40 degrees: full across its edge, thin along it. That is a thin line swept
 * along the edge, here in four copies that overlap, so no light shows between them.
 */
const NIB = [-0.84, -0.28, 0.28, 0.84].map((along) => polar(along, 40));

interface River {
  readonly course: ReadonlyArray<Vec>;
  /** How hard the brush was pressed on the way. */
  readonly widths: ReadonlyArray<number>;
}

const RIVERS: ReadonlyArray<River> = [
  {
    course: [
      [300, 147.9],
      [330, 204.5],
      [352, 243.5],
      [330, 293],
      [318, 363.8],
      [290, 434.6],
      [270, 505.4],
    ],
    widths: [0.1, 1.2, 1.9, 2, 1.9, 2.4, 2.1, 2.1, 2.1, 1.2, 0.1],
  },
  {
    course: [
      [600, 239.9],
      [650, 266.5],
      [690, 356.7],
      [730, 416.9],
      [780, 505.4],
    ],
    widths: [0.1, 1.2, 1.9, 2, 2, 1.9, 2.5, 1.9, 2.2, 1.3, 0.1],
  },
  {
    course: [
      [470, 178],
      [440, 213.4],
      [395, 239.9],
      [352, 243.5],
    ],
    widths: [0.1, 0.7, 1.2, 1.3, 1.6, 1.6, 1.5, 0.8, 0.1],
  },
];

const CROWN = path()
  .moveTo([-3.2, 0])
  .curveTo([-3.2, -4.8], [3.2, -4.8], [3.2, 0])
  .curveTo([3.2, 2.1], [-3.2, 2.1], [-3.2, 0])
  .close();

const TRUNK = line([0, 0], [0, 3]);

interface Wood {
  readonly at: Vec;
  readonly radius: Vec;
  readonly seed: number;
  readonly appears: number;
}

const WOODS: ReadonlyArray<Wood> = [
  { at: [420, 266.5], radius: [68, 40], seed: 21, appears: 1.6 },
  { at: [268, 363.8], radius: [46, 26], seed: 22, appears: 1.8 },
  { at: [545, 390.4], radius: [60, 30], seed: 23, appears: 2 },
  { at: [196, 178], radius: [44, 24], seed: 24, appears: 1.9 },
  { at: [740, 147.9], radius: [56, 26], seed: 25, appears: 2.1 },
  { at: [420, 434.6], radius: [40, 18], seed: 26, appears: 2.2 },
];

/** Trees on a loose grid inside an ellipse, growing in from the back in four bands. */
const wood = ({ at, radius: [rx, ry], seed, appears }: Wood, intro: boolean) => {
  const next = random(seed);
  const trees: Array<Vec> = [];

  for (let y = -ry; y <= ry; y += 7) {
    for (let x = -rx; x <= rx; x += 8) {
      const [dx, dy] = [x + (next() - 0.5) * 5, y + (next() - 0.5) * 4];

      if ((dx / rx) ** 2 + (dy / ry) ** 2 <= 1 - next() * 0.25) {
        trees.push([Math.round(dx * 10) / 10, Math.round(dy * 10) / 10]);
      }
    }
  }

  trees.sort((a, b) => a[1] - b[1]);

  return [0, 1, 2, 3].map((band) => {
    const [from, to] = [band, band + 1].map((edge) => Math.ceil((edge * trees.length) / 4));
    const own = trees.slice(from, to);

    return group({ at, motion: [intro && enter(span(appears + band * 0.15, 0.5))] }, [
      shape({
        geometry: merge(...own.map((tree) => moved(CROWN, tree))),
        fill: MAP.land,
        stroke: { paint: MAP.ink, width: 0.8 },
      }),
      shape({
        geometry: merge(...own.map((tree) => moved(TRUNK, tree))),
        stroke: { paint: MAP.ink, width: 0.8 },
      }),
    ]);
  });
};

interface Range {
  readonly spine: ReadonlyArray<Vec>;
  readonly seed: number;
  readonly size: number;
  readonly spacing: number;
  readonly appears: number;
}

const RANGES: ReadonlyArray<Range> = [
  {
    spine: [
      [560, 116],
      [590, 186.8],
      [600, 257.6],
    ],
    seed: 31,
    size: 22,
    spacing: 12,
    appears: 1.2,
  },
  {
    spine: [
      [600, 321.3],
      [590, 372.7],
      [612, 431.1],
    ],
    seed: 32,
    size: 22,
    spacing: 12,
    appears: 1.4,
  },
  {
    spine: [
      [150, 355],
      [196, 390.4],
      [240, 416.9],
    ],
    seed: 35,
    size: 14,
    spacing: 11,
    appears: 1.6,
  },
  {
    spine: [
      [268, 142.6],
      [300, 130.2],
      [340, 139],
    ],
    seed: 33,
    size: 18,
    spacing: 12,
    appears: 1.5,
  },
  {
    spine: [
      [720, 239.9],
      [772, 222.2],
      [822, 248.8],
      [830, 301.9],
    ],
    seed: 34,
    size: 16,
    spacing: 11,
    appears: 1.7,
  },
];

/** Peaks scattered along a spine, drawn from the back to the front, with their right sides hatched. */
const range = ({ spine, seed, size, spacing, appears }: Range, intro: boolean) => {
  const next = random(seed);
  const ridge = spline(spine);
  const total = length(ridge);
  const peaks: Array<{ readonly at: Vec; readonly w: number; readonly h: number }> = [];

  for (let far = 0; far < total; far += spacing * (0.7 + next() * 0.6)) {
    const [x, y] = pointAt(ridge, far / total).point;

    for (let k = 0; k < (next() < 0.5 ? 2 : 1); k++) {
      const h = size * (0.65 + next() * 0.5);

      peaks.push({
        at: [x + (next() - 0.5) * spacing * 1.6, y + (next() - 0.5) * spacing * 1.4],
        h,
        w: h * (1.15 + next() * 0.35),
      });
    }
  }

  return peaks
    .sort((a, b) => a.at[1] - b.at[1])
    .map(({ at, w, h }, i) => {
      const slopes: ReadonlyArray<Vec> = [
        ...along(
          path()
            .moveTo([-w / 2, 0])
            .quadTo([-w * 0.3, -h * 0.55], [-w * 0.06, -h]),
          3,
        ),
        [w * 0.12, -h * 0.72],
        [w * 0.2, -h * 0.78],
        [w / 2, 0],
      ];

      const hatches = [0.18, 0.34, 0.5, 0.66, 0.82].map((share) => {
        const [x, y] = [w * (0.56 * share - 0.06), h * (share - 1)];

        return pen(
          [
            [x, y],
            [x - w * 0.1, Math.min(0, y + h * 0.32)],
          ],
          0.65,
          0.3,
        );
      });

      return group(
        {
          at,
          motion: [
            intro &&
              enter(span(appears + Math.floor(i / 4) * 0.05, 0.35), { from: { offset: [0, 4] } }),
          ],
        },
        [
          shape({ geometry: polygon(slopes), fill: MAP.land }),
          shape({ geometry: merge(pen(slopes, 1.05), ...hatches), fill: MAP.ink }),
        ],
      );
    });
};

/** Mount Cinder from its left foot over the rim of its crater to its right foot. */
const CONE: ReadonlyArray<Vec> = [
  ...along(path().moveTo([-52, 0]).quadTo([-40, -6], [-34, -16]), 5),
  [-26, -24],
  [-22, -22],
  ...along(path().moveTo([-9, -54]).quadTo([0, -49], [9, -54]), 5),
  [20, -30],
  [26, -32],
  ...along(path().moveTo([36, -14]).quadTo([42, -4], [52, 0]), 5),
];

const LAVA: ReadonlyArray<ReadonlyArray<Vec>> = [
  [
    [-4, -52],
    [-7.8, -43],
    [-13, -36],
    [-17.5, -27.5],
    [-23, -14],
  ],
  [
    [2, -51],
    [4.5, -38.5],
    [4, -29],
    [7.3, -20.5],
    [13, -11],
  ],
];

const volcano = (intro: boolean) =>
  group({ at: CINDER, motion: [intro && enter(span(2.2, 0.6), { from: { offset: [0, 6] } })] }, [
    shape({ geometry: polygon(CONE), fill: MAP.land }),
    shape({
      geometry: merge(
        pen([...CONE, [-52, 0]], 1.5),
        pen(along(path().moveTo([-9, -54]).quadTo([0, -58], [9, -54]), 5), 1.05),
        ...Array.from({ length: 9 }, (_, i) => {
          const share = (i + 1) / 10;
          const [x, y] = [9 + 43 * share, 54 * (share - 1)];

          return pen(
            [
              [x, y],
              [x - 6 - share * 4, y + 10 + share * 6],
            ],
            0.65,
            0.3,
          );
        }),
      ),
      fill: MAP.ink,
    }),
    shape({
      geometry: merge(
        ...LAVA.map((flow) => brush(flow, [0.1, 1.1, 2.4, 2.5, 2.3, 1, 0.1], { samples: 12 })),
      ),
      fill: MAP.red,
    }),
  ]);

export const terrain = (intro: boolean) => [
  group(
    { motion: [intro && enter(span(0.2, 1))] },
    RIPPLES.map(({ width, paint, opacity }, i) =>
      shape({
        geometry: LAND,
        stroke: { paint, width, join: "round" },
        opacity,
        motion: [intro && enter(span(0.2 + i * 0.15, 0.8))],
      }),
    ),
  ),
  shape({ geometry: LAND, fill: MAP.land, motion: [intro && enter(span(0.1, 1))] }),
  group(
    { mask: intro && reveal(LAND, span(0.1, 1.6)) },
    NIB.map((at) =>
      shape({ geometry: LAND, at, stroke: { paint: MAP.ink, width: 0.91, join: "round" } }),
    ),
  ),
  group(
    { clip: LAND },
    RIVERS.map(({ course, widths }, i) =>
      shape({
        geometry: brush(course, widths, { samples: 40 }),
        fill: MAP.river,
        mask: intro && reveal(spline(course), span(1.8 + i * 0.3, 1.4)),
      }),
    ),
  ),
  WOODS.map((each) => wood(each, intro)),
  RANGES.map((each) => range(each, intro)),
  volcano(intro),
];
