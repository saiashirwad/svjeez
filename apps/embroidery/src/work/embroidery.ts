// oxlint-disable typescript/no-non-null-assertion -- ported geometry: indices are in range by construction
import {
  band,
  baghLozenge,
  spine,
  curve,
  lozenge,
  lozengeQuarters,
  mirrorPatch,
  shiftPatch,
} from "./phulkari.ts";
import type { Patch, Pt, Silk } from "./phulkari.ts";

/** Untwisted pat silk, as phulkari uses it: golden yellow above all, with saffron, ivory, magenta and a leaf green. */
export const silk = {
  gold: { deep: "#B07A2C", base: "#D9A243", light: "#EDBE5E", glint: "#F8DA8A" },
  saffron: { deep: "#B04F22", base: "#D86E2F", light: "#EC8E44", glint: "#F6AE66" },
  ivory: { deep: "#C9B593", base: "#E6D6B4", light: "#F4E9CE", glint: "#FFF7E4" },
  magenta: { deep: "#9E2C55", base: "#C6416E", light: "#DC5F8A", glint: "#EC84A6" },
  green: { deep: "#3B6648", base: "#4C8259", light: "#629D6F", glint: "#80B98B" },
} as const satisfies Record<string, Silk>;

/** The angle of the line from a to b, in degrees. */
const bearing = (a: Pt, b: Pt) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;

/**
 * A feather or leaf from root to tip, split along its midrib. Each half's floats run at `slant` degrees to the
 * rib, mirrored, so the two halves catch the light differently: a herringbone.
 */
export const leaf = (
  root: Pt,
  tip: Pt,
  width: number,
  s: Silk,
  slant = 50,
  belly = 0.45,
): Array<Patch> => leafWith(root, tip, width, s, slant, belly).patches;

/** A leaf's patches, and its whole outline (to cut it out of what lies under it). */
const leafWith = (root: Pt, tip: Pt, width: number, s: Silk, slant = 50, belly = 0.45) => {
  const [dx, dy] = [tip[0] - root[0], tip[1] - root[1]];
  const len = Math.hypot(dx, dy);
  const [nx, ny] = [-dy / len, dx / len];
  const at = (t: number, off: number): Pt => [
    root[0] + dx * t + nx * off,
    root[1] + dy * t + ny * off,
  ];
  const half = (side: 1 | -1): Array<Pt> =>
    curve(
      root,
      [
        at(belly * 0.4, side * width * 0.45),
        at(belly, side * width * 0.55),
        at(belly + 0.08, side * width * 0.5),
      ],
      [at(0.75, side * width * 0.45), at(0.92, side * width * 0.15), tip],
    );
  const rib = bearing(root, tip);
  const [a, b] = [half(1), half(-1)];
  return {
    patches: [
      { rings: [a], angle: rib + slant, silk: s },
      { rings: [b], angle: rib - slant, silk: s },
    ],
    outline: [...a, ...b.slice(0, -1).reverse()],
  };
};

/**
 * A peafowl facing right, its feet on y = 0 and its breast near x = 60: a train of three long feathers with
 * lozenge eyes, a gold body with a saffron wing, a slender neck and a crest of three silk tips.
 */
export const peafowl = (): Array<Patch> => {
  const body = curve(
    [34, -178],
    [
      [62, -162],
      [68, -114],
      [42, -88],
    ],
    [
      [16, -64],
      [-40, -70],
      [-80, -100],
    ],
    [
      [-96, -116],
      [-64, -152],
      [-24, -168],
    ],
    [
      [0, -180],
      [20, -184],
      [34, -178],
    ],
  );
  const wing = leafWith([24, -150], [-84, -108], 36, silk.saffron, 40, 0.4);
  /** The neck: an S rising from the breast, thick at the shoulder and fine under the head. */
  const neckSpine = spine([30, -172], [16, -214], [62, -226], [56, -268], 9);
  const neck = band(neckSpine, [40, 34, 27, 22, 19, 18, 17, 17, 17, 17], silk.gold);
  const spots = [
    [-44, -138],
    [-20, -150],
    [4, -156],
  ].map(([x, y]) => lozenge([x!, y!], 12, 14));
  const head = curve(
    [42, -268],
    [
      [40, -292],
      [70, -302],
      [80, -284],
    ],
    [
      [86, -280],
      [92, -276],
      [102, -272],
    ],
    [
      [90, -266],
      [80, -264],
      [72, -260],
    ],
    [
      [60, -254],
      [44, -258],
      [42, -268],
    ],
  );
  const eye = lozenge([66, -280], 8, 6);
  const train = (
    [
      [[-128, -262], 30],
      [[-168, -214], 34],
      [[-188, -152], 36],
      [[-178, -90], 34],
      [[-140, -40], 30],
    ] as const
  ).flatMap(([tip, w], i): Array<Patch> => {
    const root: Pt = [-70, -126 + i * 5];
    const t = 0.8;
    const eyeAt: Pt = [root[0] + (tip[0] - root[0]) * t, root[1] + (tip[1] - root[1]) * t];
    const eyeRing = lozenge(eyeAt, 19, 21);
    return [
      ...leaf(root, tip, w, i % 2 ? silk.gold : silk.saffron, 52).map((p) => ({
        ...p,
        rings: [...p.rings, eyeRing],
      })),
      ...baghLozenge(eyeAt, 19, 21, silk.ivory, { silk: silk.magenta, scale: 0.5 }),
    ];
  });
  const crest = (
    [
      [46, -330],
      [62, -338],
      [78, -332],
    ] as const
  ).flatMap((c) => baghLozenge(c, 14, 17, silk.magenta));
  return [
    ...train,
    { rings: [body, wing.outline, ...spots], angle: 0, silk: silk.gold },
    ...wing.patches,
    ...spots.map((s) => ({ rings: [s], angle: 90, silk: silk.magenta })),
    ...neck,
    { rings: [head, eye], angle: 0, silk: silk.gold },
    ...crest,
  ];
};

/** The bird facing left, mirrored about x = 0. */
export const peafowlLeft = (): Array<Patch> => peafowl().map((p) => mirrorPatch(p));

/** Crest stems and legs: lines of stem stitch, drawn as plain strokes. */
export const peafowlLines = (flip = false): string => {
  const f = (x: number) => (flip ? -x : x);
  return [
    `M${f(58)} -290L${f(46)} -324M${f(62)} -292L${f(62)} -331M${f(66)} -290L${f(78)} -325`,
    `M${f(-6)} -66L${f(-12)} -4M${f(-12)} -4L${f(-26)} 0M${f(-12)} -4L${f(0)} 0`,
    `M${f(18)} -70L${f(20)} -4M${f(20)} -4L${f(6)} 0M${f(20)} -4L${f(32)} 0`,
  ].join("");
};

/**
 * The tree between the birds: a green stem rising from a lozenge mound, three blossoms of nested lozenges up it,
 * and pairs of leaves. Centred on x = 0, its foot on y = 0.
 */
export const tree = (): Array<Patch> => {
  const blossoms: Array<[Pt, number]> = [
    [[0, -448], 70],
    [[0, -334], 54],
    [[0, -232], 44],
    [[0, -144], 36],
  ];
  const leaves = (
    [
      [-392, 38, 56],
      [-284, 34, 48],
      [-190, 30, 42],
      [-104, 26, 36],
    ] as const
  ).flatMap(([y, reach, w]) => {
    const left = leaf([-3, y], [-reach - 18, y - 30], w * 0.5, silk.green, 45);
    return [...left, ...left.map((p) => mirrorPatch(p))];
  });
  const stem: Patch = {
    rings: [
      [
        [-3.5, -420],
        [3.5, -420],
        [4.5, -30],
        [-4.5, -30],
      ],
    ],
    angle: 90,
    silk: silk.green,
  };
  return [
    stem,
    ...leaves,
    ...blossoms.flatMap(([c, s], i) =>
      baghLozenge(c, s, s * 1.22, i % 2 === 0 ? silk.magenta : silk.gold, {
        silk: i % 2 === 0 ? silk.ivory : silk.magenta,
        scale: 0.46,
      }),
    ),
    ...baghLozenge([0, -16], 64, 32, silk.gold, { silk: silk.saffron, scale: 0.5 }),
  ];
};

/**
 * The top band: a row of large gold bagh lozenges with magenta hearts, small saffron lozenges between, all
 * spanning `width` and centred on x = 0, y = 0.
 */
export const lozengeBand = (width: number, size = 56): Array<Patch> => {
  const count = Math.max(1, Math.floor((width - size * 0.2) / (size * 1.18)));
  const step = width / count;
  return Array.from({ length: count }, (_, i) => -width / 2 + step * (i + 0.5)).flatMap((x, i) => [
    ...baghLozenge([x, 0], size, size * 1.1, silk.gold, {
      silk: i % 2 ? silk.ivory : silk.magenta,
      scale: 0.42,
    }),
    ...(i > 0 ? baghLozenge([x - step / 2, 0], size * 0.3, size * 0.36, silk.saffron) : []),
  ]);
};

/**
 * One cell of the side border, `width` wide and `period` tall, its outer edge on x = 0: a saffron triangle
 * pointing in, and a small gold lozenge where two triangles meet. Repeats down the card with no seam.
 */
const sideCell = (width: number, period: number, y = 0, variant = 0): Array<Patch> => {
  const [triangle, lozengeSilk] = WAYS[variant % WAYS.length]!;
  return [
    {
      rings: [
        [
          [0, y + 1.5],
          [width * 0.72, y + period / 2],
          [0, y + period - 1.5],
        ],
      ],
      angle: 90,
      silk: triangle,
    },
    ...baghLozenge([width * 0.72, y], width * 0.42, period * 0.36, lozengeSilk),
  ];
};

/** Three colourways, so the side border is a rhythm and not wallpaper: the border repeats every `WAYS.length` cells. */
const WAYS: ReadonlyArray<readonly [Silk, Silk]> = [
  [silk.saffron, silk.gold],
  [silk.magenta, silk.ivory],
  [silk.gold, silk.saffron],
];
export const sideBand = (
  width: number,
  period: number,
  from: number,
  to: number,
  flip = false,
): Array<Patch> => {
  const cells: Array<Patch> = [];
  for (let y = from, k = 0; y + period <= to + 0.01; y += period, k++) {
    cells.push(...sideCell(width, period, y, k));
  }
  return flip ? cells.map((p) => mirrorPatch(p)) : cells;
};

/** A small lozenge to mark each event, worked in gold with a magenta heart, a saffron seed either side. */
export const marker = (c: Pt, size = 18): Array<Patch> => [
  ...baghLozenge(c, size, size * 1.2, silk.gold, { silk: silk.magenta, scale: 0.45 }),
  ...baghLozenge([c[0] - size * 1.05, c[1]], size * 0.4, size * 0.48, silk.saffron),
  ...baghLozenge([c[0] + size * 1.05, c[1]], size * 0.4, size * 0.48, silk.saffron),
];

/** The ground the birds stand on: a row of small lozenges, alternately gold and saffron, centred on x = 0. */
export const groundRow = (width: number, size = 16): Array<Patch> => {
  const count = Math.floor(width / (size * 1.25));
  const step = width / count;
  return Array.from({ length: count }, (_, i) =>
    baghLozenge(
      [-width / 2 + step * (i + 0.5), 0],
      size,
      size * 0.9,
      i % 2 ? silk.saffron : silk.gold,
    ),
  ).flat();
};

export { lozengeQuarters, shiftPatch };
