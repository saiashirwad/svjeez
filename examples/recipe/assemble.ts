import {
  alpha,
  circle,
  ease,
  group,
  line,
  mix,
  path,
  rect,
  run,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { SceneElement } from "svjeez";
import { activeMinutes, recipe, totalMinutes } from "./recipe";
import type { Step } from "./recipe";
import { palette, sans, serif } from "./style";
import { required } from "../required.ts";

type Pt = [number, number];
interface Frame {
  readonly t: number;
  readonly p: Pt;
  readonly s: number;
  readonly o: number;
  readonly c?: typeof ease.out;
}
interface Atom {
  readonly w: number;
  readonly space?: true;
  readonly slot?: number;
  readonly node: (x: number, y: number) => Array<SceneElement>;
}

const body = serif.face(400);
const bold = serif.face(600);
const slant = serif.face(400, true);
const label = sans.face(400);
const labelBold = sans.face(600);

const SIZE = 34; // sentence type
const LINE = 62;
const LEFT = 140;
const WRAP = 1000;
const MID_Y = 300;
const CHIP_H = 48;
const CHIP_PAD = 12;
const SHELF_SCALE = 0.6;
const MAP_SCALE = 0.8;
const AXIS_X = 150;
const AXIS_END = 1190;
const AXIS_Y = 672;
const MAP_AXIS_Y = 446;
const PER_MIN = (AXIS_END - AXIS_X) / totalMinutes;
const steps = recipe.steps;

const wordsIn = (step: Step) =>
  step.tokens.reduce((n, t) => n + t.text.split(/\s+/).filter(Boolean).length, 0);

// Timeline. Each step: enter 1.2s, read, collapse, park. Zoom-outs follow step 4 and the last step.
const starts: Array<number> = [];
const collapses: Array<number> = [];
let clock = 0.5;
let midAt = 0;
for (const step of steps) {
  starts[step.index] = clock;
  collapses[step.index] = clock + 1.2 + 2 + 0.13 * wordsIn(step);
  clock = required(collapses[step.index]) + 1.3;
  if (step.index === 3) {
    midAt = required(collapses[3]) + 1.5;
    clock = midAt + 6.2;
  }
}
const endAt = required(collapses[7]) + 1.5;
const duration = endAt + 11;

/** Opacity that is 1 inside each window, with a fade in and a shorter fade out. */
const shown = (windows: ReadonlyArray<readonly [number, number]>, fadeIn = 0.4, fadeOut = 0.3) =>
  track.keyframes([
    [0, 0],
    ...windows.flatMap(([from, to]): Array<[number, number]> =>
      to >= duration
        ? [
            [from, 0],
            [from + fadeIn, 1],
          ]
        : [
            [from, 0],
            [from + fadeIn, 1],
            [to, 1],
            [to + fadeOut, 0],
          ],
    ),
  ]);

const chipWidth = steps.map((s) => bold.measure(s.makes, 32) + 2 * CHIP_PAD);

// Shelf: one row per lane, x by start minute; chips that would overlap in a lane slide right.
const lanes = ["rice", "dal", "board", "tadka"] as const;
const shelf: Array<Pt> = [];
const taken: Record<string, number> = {};
for (const step of [...steps].sort((a, b) => a.start - b.start)) {
  const w = required(chipWidth[step.index]) * SHELF_SCALE;
  const x = Math.min(Math.max(AXIS_X + step.start * PER_MIN, taken[step.lane] ?? 0), 1230 - w);
  taken[step.lane] = x + w + 8;
  shelf[step.index] = [x, 536 + lanes.indexOf(step.lane) * 32];
}

// Map: the shelf zoomed out, one row per step lane (the tadka lane needs two), bars show hands-on and waiting time.
const mapRows = [0, 1, 1, 0, 2, 4, 3, 1];
const map: Array<Pt> = steps.map((s) => [
  Math.min(AXIS_X + s.start * PER_MIN, 1230 - required(chipWidth[s.index]) * MAP_SCALE),
  120 + required(mapRows[s.index]) * 62,
]);
const mapCenter = (i: number): Pt => [
  required(map[i])[0] + (required(chipWidth[i]) * MAP_SCALE) / 2,
  required(map[i])[1] + (CHIP_H * MAP_SCALE) / 2,
];

// Sentences.
const plans = steps.map((step) => {
  const a = required(starts[step.index]);
  const c = required(collapses[step.index]);
  const gap = body.measure(" ", SIZE);
  const atoms: Array<Atom> = [];
  let ingredients = 0;
  let times = 0;
  for (const token of step.tokens) {
    if (
      token.kind === "text" ||
      token.kind === "verb" ||
      token.kind === "cue" ||
      token.kind === "technique"
    ) {
      const face = { text: body, verb: bold, cue: slant, technique: body }[token.kind];
      const fill = {
        text: palette.text,
        verb: palette.verb,
        cue: palette.cue,
        technique: palette.technique,
      }[token.kind];
      for (const piece of token.text.split(/(\s+)/).filter(Boolean)) {
        const w = face.measure(piece, SIZE);
        atoms.push(
          /^\s+$/.test(piece)
            ? { w: gap, space: true, node: () => [] }
            : {
                w,
                node: (x, y) => [
                  text(
                    { font: face, size: SIZE, at: [x, y], anchor: "baseline-left", fill },
                    piece,
                  ),
                  ...(token.kind === "technique"
                    ? [
                        shape({
                          geometry: line([x, y + 9], [x + w, y + 9]),
                          stroke: {
                            paint: palette.technique,
                            width: 2.5,
                            dash: [0.1, 6],
                            cap: "round",
                          },
                        }),
                      ]
                    : []),
                ],
              },
        );
      }
    } else if (token.kind === "ingredient") {
      const amountW = token.amount ? labelBold.measure(token.amount, 22) + 8 : 0;
      const k = ingredients++;
      atoms.push({
        w: amountW + body.measure(token.text, SIZE),
        node: (x, y) => [
          group(
            {
              opacity: track(0).to(1, span(a + 0.5 + k * 0.12, 0.4)),
              offset: track<Pt>([0, 12]).to([0, 0], span(a + 0.5 + k * 0.12, 0.4)),
            },
            [
              ...(token.amount
                ? [
                    text(
                      {
                        font: labelBold,
                        size: 22,
                        at: [x, y],
                        anchor: "baseline-left",
                        fill: palette.ingredient,
                      },
                      token.amount,
                    ),
                  ]
                : []),
              text(
                {
                  font: body,
                  size: SIZE,
                  at: [x + amountW, y],
                  anchor: "baseline-left",
                  fill: palette.ingredient,
                },
                token.text,
              ),
            ],
          ),
        ],
      });
    } else if (token.kind === "product") {
      atoms.push({ w: required(chipWidth[token.from]), slot: token.from, node: () => [] });
    } else if (token.kind === "cookware") {
      const w = body.measure(token.text, SIZE) + 20;
      atoms.push({
        w,
        node: (x, y) => [
          shape({
            geometry: rect(w, 42, { radius: 21 }),
            at: [x, y - 31],
            stroke: { paint: palette.cookware, width: 1.5 },
          }),
          text(
            {
              font: body,
              size: SIZE,
              at: [x + 10, y],
              anchor: "baseline-left",
              fill: palette.cookware,
            },
            token.text,
          ),
        ],
      });
    } else {
      const w = bold.measure(token.text, SIZE) + 20;
      const bar = Math.max(10, token.minutes * 7);
      const k = times++;
      atoms.push({
        w,
        node: (x, y) => [
          shape({ geometry: rect(w, 42, { radius: 10 }), at: [x, y - 31], fill: palette.timeFill }),
          text(
            {
              font: bold,
              size: SIZE,
              at: [x + 10, y],
              anchor: "baseline-left",
              fill: palette.time,
            },
            token.text,
          ),
          shape({
            geometry: rect(bar, 4, { radius: 2 }),
            offset: [x, y + 15],
            origin: [0, 0],
            fill: palette.time,
            scale: track<Pt>([0, 1]).to([1, 1], span(a + 1 + k * 0.3, 0.6), { curve: ease.inOut }),
          }),
        ],
      });
    }
  }

  const rows: Array<Array<{ x: number; atom: Atom }>> = [[]];
  let x = 0;
  let unit: Array<Atom> = [];
  let before = 0;
  const flush = () => {
    if (unit.length === 0) {
      return;
    }
    const w = unit.reduce((sum, u) => sum + u.w, 0);
    let row = required(rows.at(-1));
    if (row.length > 0 && x + before + w > WRAP) {
      rows.push([]);
      row = required(rows.at(-1));
      x = 0;
    } else if (row.length > 0) {
      x += before;
    }
    for (const u of unit) {
      row.push({ x, atom: u });
      x += u.w;
    }
    unit = [];
  };
  for (const atom of atoms) {
    if (atom.space) {
      flush();
      before = atom.w;
    } else {
      unit.push(atom);
    }
  }
  flush();

  const first = MID_Y - ((rows.length - 1) * LINE) / 2 + 10;
  const last = first + (rows.length - 1) * LINE;
  const width = Math.max(...rows.map((r) => (r.at(-1)?.x ?? 0) + (r.at(-1)?.atom.w ?? 0)));
  const slots: Array<{ from: number; at: Pt }> = [];
  const nodes = rows.flatMap((row, n) =>
    row.flatMap(({ x: dx, atom }) => {
      const y = first + n * LINE;
      if (atom.slot !== undefined) {
        slots.push({ from: atom.slot, at: [LEFT + dx, y - 35] });
      }
      return atom.node(LEFT + dx, y);
    }),
  );
  const center: Pt = [LEFT + width / 2, MID_Y];
  const techniques = step.tokens.flatMap((t) => (t.kind === "technique" ? [t] : []));

  return {
    step,
    center,
    slots,
    sentence: group(
      {
        opacity: track(0).to(1, span(a, 0.45)).to(0, span(c, 0.4), { curve: ease.in }),
        scale: track(1).to(0.94, span(c, 0.5), { curve: ease.in }),
      },
      nodes,
    ),
    notes: [
      group({ opacity: shown([[a, c]], 0.35, 0.3) }, [
        text(
          { font: label, size: 20, at: [LEFT, 100], anchor: "baseline-left", fill: palette.muted },
          [
            run({ font: labelBold, fill: palette.text }, "Step " + (step.index + 1)),
            " · min " + step.start,
          ],
        ),
        ...step.uses.map((from) =>
          shape({
            geometry: rect(required(chipWidth[from]) * SHELF_SCALE, CHIP_H * SHELF_SCALE, {
              radius: 7,
            }),
            at: required(shelf[from]),
            stroke: { paint: palette.product, width: 1.5, dash: [4, 4] },
          }),
        ),
      ]),
      ...(techniques.length === 0
        ? []
        : [
            group(
              { opacity: shown([[a + 1.3, c]], 0.4, 0.3) },
              techniques.map((t) =>
                text(
                  {
                    font: label,
                    size: 20,
                    at: [LEFT, last + 78],
                    anchor: "baseline-left",
                    width: WRAP,
                    fill: palette.muted,
                  },
                  [run({ font: labelBold, fill: palette.technique }, t.text), " — " + t.gloss],
                ),
              ),
            ),
          ]),
      ...(slots.length === 0
        ? []
        : [
            group(
              { opacity: shown([[a + 1.2, c]], 0.35, 0.3) },
              slots.map((s) =>
                text(
                  {
                    font: label,
                    size: 14,
                    at: [s.at[0], s.at[1] + CHIP_H + 12],
                    anchor: "baseline-left",
                    fill: palette.product,
                  },
                  "from step " + (s.from + 1),
                ),
              ),
            ),
          ]),
    ],
  };
});

// Chips: one per product, travelling shelf -> sentence slot -> merged into the next product -> shelf -> map.
const chips = steps.map((step) => {
  const i = step.index;
  const w = required(chipWidth[i]);
  const consumer = steps.find((s) => s.uses.includes(i));
  const born = required(collapses[i]);
  const at: Pt = [required(plans[i]).center[0] - w / 2, required(plans[i]).center[1] - CHIP_H / 2];
  const f: Array<Frame> = [
    { t: born + 0.15, p: at, s: 0.92, o: 0 },
    { t: born + 0.6, p: at, s: 1, o: 1, c: ease.out },
    { t: born + 0.8, p: at, s: 1, o: 1 },
    { t: born + 1.45, p: required(shelf[i]), s: SHELF_SCALE, o: 1, c: ease.inOut },
  ];
  const onShelf = (until: number) =>
    !consumer || required(collapses[consumer.index]) + 0.55 > until;
  const zoom = (when: number, back: boolean) => {
    if (i >= 4 && when === midAt) {
      return;
    }
    if (when === midAt ? i > 3 : false) {
      return;
    }
    const present = onShelf(when);
    if (present) {
      f.push(
        { t: when, p: required(shelf[i]), s: SHELF_SCALE, o: 1 },
        { t: when + 1, p: required(map[i]), s: MAP_SCALE, o: 1, c: ease.inOut },
      );
      if (back) {
        f.push(
          { t: when + 5.4, p: required(map[i]), s: MAP_SCALE, o: 1 },
          { t: when + 6.2, p: required(shelf[i]), s: SHELF_SCALE, o: 1, c: ease.inOut },
        );
      }
    } else {
      const l = required(f.at(-1));
      f.push(
        { t: when - 0.05, p: l.p, s: l.s, o: 0 },
        { t: when, p: required(map[i]), s: MAP_SCALE, o: 0 },
        { t: when + 0.9, p: required(map[i]), s: MAP_SCALE, o: 1, c: ease.out },
      );
      if (back) {
        f.push(
          { t: when + 5.4, p: required(map[i]), s: MAP_SCALE, o: 1 },
          { t: when + 6, p: required(map[i]), s: MAP_SCALE, o: 0, c: ease.in },
        );
      }
    }
  };
  // Chronological: park, (mid zoom if it falls before use), use, final zoom.
  const useAt = consumer ? required(starts[consumer.index]) : Infinity;
  if (i <= 3 && midAt < useAt) {
    zoom(midAt, true);
  }
  if (consumer) {
    const k = consumer.uses.indexOf(i);
    const slot = required(required(plans[consumer.index]).slots.find((s) => s.from === i)).at;
    const sink = required(plans[consumer.index]).center;
    const a = required(starts[consumer.index]) + k * 0.15;
    f.push(
      { t: a + 0.2, p: required(shelf[i]), s: SHELF_SCALE, o: 1 },
      { t: a + 1.1, p: slot, s: 1, o: 1, c: ease.inOut },
      { t: required(collapses[consumer.index]), p: slot, s: 1, o: 1 },
      {
        t: required(collapses[consumer.index]) + 0.55,
        p: [sink[0] - w / 2, sink[1] - CHIP_H / 2],
        s: 0.8,
        o: 0,
        c: ease.in,
      },
    );
    if (i <= 3 && midAt > useAt) {
      zoom(midAt, true);
    }
  }
  zoom(endAt, false);
  return group(
    {
      key: "chip-" + i,
      offset: track.keyframes(f.map((k): [number, Pt, typeof ease.out?] => [k.t, k.p, k.c])),
      scale: track.keyframes(f.map((k): [number, number, typeof ease.out?] => [k.t, k.s, k.c])),
      opacity: track.keyframes(f.map((k): [number, number, typeof ease.out?] => [k.t, k.o, k.c])),
      origin: [0, 0],
    },
    [
      shape({ geometry: rect(w, CHIP_H, { radius: 12 }), fill: palette.productFill }),
      text(
        {
          font: bold,
          size: 32,
          at: [CHIP_PAD, 34],
          anchor: "baseline-left",
          fill: mix(palette.product, palette.text, 0.3),
        },
        step.makes,
      ),
    ],
  );
});

// Map extras: what is still to come, the minute bars and the lines from inputs to outputs.
const midWindow = [[midAt + 0.3, midAt + 5.4]] as const;
const bothWindows = [
  [midAt + 0.3, midAt + 5.4],
  [endAt + 0.3, duration],
] as const;
const ghosts = steps.slice(4).map((step) =>
  group(
    {
      offset: required(map[step.index]),
      scale: MAP_SCALE,
      origin: [0, 0],
      opacity: shown([[midAt + 0.5, midAt + 5.4]], 0.5, 0.4),
    },
    [
      shape({
        geometry: rect(required(chipWidth[step.index]), CHIP_H, { radius: 12 }),
        stroke: { paint: palette.muted, width: 1.5, dash: [5, 5] },
      }),
      text(
        {
          font: bold,
          size: 32,
          at: [CHIP_PAD, 34],
          anchor: "baseline-left",
          fill: palette.muted,
        },
        step.makes,
      ),
    ],
  ),
);
const bars = steps.map((step) => {
  const [, y] = required(map[step.index]);
  const x0 = AXIS_X + step.start * PER_MIN;
  const done = step.index <= 3;
  return group(
    {
      opacity: track.keyframes([
        [0, 0],
        [midAt + 0.5, 0],
        [midAt + 1.1, done ? 1 : 0.35],
        [midAt + 5.4, done ? 1 : 0.35],
        [midAt + 5.9, 0],
        [endAt + 0.5, 0],
        [endAt + 1.1, 1],
      ]),
    },
    [
      shape({
        geometry: rect(step.active * PER_MIN, 6, { radius: 3 }),
        at: [x0, y + CHIP_H * MAP_SCALE + 7],
        fill: palette.product,
      }),
      shape({
        geometry: rect(Math.max(1, step.wait * PER_MIN - 2), 6, { radius: 3 }),
        at: [x0 + step.active * PER_MIN + 2, y + CHIP_H * MAP_SCALE + 7],
        fill: alpha(palette.product, 0.3),
      }),
    ],
  );
});
const edges = steps.flatMap((step) =>
  step.uses.map((from, k) => {
    const [sx, sy] = mapCenter(from);
    const upward = required(mapRows[from]) > required(mapRows[step.index]);
    const sourceEnd: Pt = upward
      ? [sx, required(map[from])[1]]
      : [sx + (required(chipWidth[from]) * MAP_SCALE) / 2, sy];
    const [tx, ty] = mapCenter(step.index);
    const above = required(mapRows[from]) < required(mapRows[step.index]);
    const target: Pt =
      mapRows[from] === mapRows[step.index]
        ? [required(map[step.index])[0], ty]
        : [
            tx,
            above
              ? required(map[step.index])[1]
              : required(map[step.index])[1] + CHIP_H * MAP_SCALE,
          ];
    const mid = step.index <= 3;
    const geometry =
      mapRows[from] === mapRows[step.index]
        ? line(sourceEnd, target)
        : path()
            .moveTo(sourceEnd)
            .curveTo(
              upward ? [sourceEnd[0], sourceEnd[1] - 40] : [sourceEnd[0] + 70, sourceEnd[1]],
              [target[0], target[1] + (above ? -60 : 40)],
              target,
            );
    return shape({
      geometry,
      stroke: { paint: palette.muted, width: 2, cap: "round" },
      opacity: shown(mid ? bothWindows : [[endAt + 0.3, duration]], 0.1, 0.3),
      draw: track.keyframes(
        mid
          ? [
              [0, 0],
              [midAt + 1, 0],
              [midAt + 1.7 + k * 0.2, 1],
              [midAt + 5.8, 1],
              [midAt + 5.81, 0],
              [endAt + 1, 0],
              [endAt + 1.7, 1],
            ]
          : [
              [0, 0],
              [endAt + 1.1 + k * 0.15, 0],
              [endAt + 1.8 + k * 0.15, 1],
            ],
      ),
    });
  }),
);

const cookware = [
  ...new Set(
    steps.flatMap((s) => s.tokens.flatMap((t) => (t.kind === "cookware" ? [t.text] : []))),
  ),
];
const techniques = [
  ...new Set(
    steps.flatMap((s) =>
      s.tokens.flatMap((t) => (t.kind === "technique" ? [t.text.toLowerCase()] : [])),
    ),
  ),
];
const stats = (
  items: ReadonlyArray<{
    big: string;
    unit: string;
    sub?: string;
    fill: typeof palette.text;
    subFill: typeof palette.text;
  }>,
  windows: ReadonlyArray<readonly [number, number]>,
  delay: number,
) =>
  items.map((item, k) =>
    group(
      {
        opacity: shown(
          windows.map(([from, to]) => [from + delay + k * 0.2, to] as const),
          0.5,
          0.3,
        ),
      },
      [
        text(
          {
            font: bold,
            size: 64,
            at: [AXIS_X + k * 270, 592],
            anchor: "baseline-left",
            fill: item.fill,
          },
          item.big,
        ),
        text(
          {
            font: label,
            size: 22,
            at: [AXIS_X + k * 270 + bold.measure(item.big, 64) + 10, 592],
            anchor: "baseline-left",
            fill: palette.text,
          },
          item.unit,
        ),
        ...(item.sub
          ? [
              text(
                {
                  font: label,
                  size: 17,
                  at: [AXIS_X + k * 270, 628],
                  anchor: "baseline-left",
                  fill: item.subFill,
                },
                item.sub,
              ),
            ]
          : []),
      ],
    ),
  );

const axisShift: Array<Pt> = [
  [0, 0],
  [0, MAP_AXIS_Y - AXIS_Y],
];

export default scene(
  {
    size: [1280, 720],
    title: "Dal, rice and tadka, step by step",
    desc: "Eight recipe steps read one at a time. Products of earlier steps lift off a time shelf into the sentence that uses them, then the finished step parks on the shelf. The shelf zooms out after step 4 and at the end to show how the steps feed each other, and how long the recipe takes.",
    duration,
    theme: palette,
    loop: false,
    still: duration - 1,
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: palette.background }),
    // Minute axis: the shelf's floor, which rises with the shelf.
    group(
      {
        opacity: track(0).to(1, span(0.1, 0.6)),
        offset: track.keyframes([
          [0, required(axisShift[0])],
          [midAt, required(axisShift[0])],
          [midAt + 1, required(axisShift[1]), ease.inOut],
          [midAt + 5.4, required(axisShift[1])],
          [midAt + 6.2, required(axisShift[0]), ease.inOut],
          [endAt, required(axisShift[0])],
          [endAt + 1, required(axisShift[1]), ease.inOut],
        ]),
      },
      [
        shape({
          geometry: line([AXIS_X, AXIS_Y], [AXIS_END, AXIS_Y]),
          stroke: { paint: palette.muted, width: 2 },
        }),
        ...[0, 10, 20, 30, totalMinutes].flatMap((m) => [
          shape({
            geometry: line([AXIS_X + m * PER_MIN, AXIS_Y - 5], [AXIS_X + m * PER_MIN, AXIS_Y + 5]),
            stroke: { paint: palette.muted, width: 2 },
          }),
          text(
            {
              font: label,
              size: 14,
              at: [AXIS_X + m * PER_MIN, AXIS_Y + 26],
              anchor: "baseline",
              fill: palette.muted,
            },
            m === totalMinutes ? m + " min" : String(m),
          ),
        ]),
        group({ opacity: shown([[midAt + 0.6, midAt + 5.4]], 0.5, 0.4) }, [
          shape({
            geometry: circle(6),
            offset: [AXIS_X + required(steps[3]).start * PER_MIN, AXIS_Y],
            fill: palette.time,
          }),
          text(
            {
              font: labelBold,
              size: 15,
              at: [AXIS_X + required(steps[3]).start * PER_MIN, AXIS_Y - 18],
              anchor: "baseline",
              fill: palette.time,
            },
            "step 4 · min " + required(steps[3]).start,
          ),
        ]),
      ],
    ),
    group({ opacity: shown(bothWindows, 0.6, 0.4) }, [
      text(
        {
          font: labelBold,
          size: 22,
          at: [AXIS_X, 76],
          anchor: "baseline-left",
          fill: palette.text,
        },
        recipe.title,
      ),
      shape({ geometry: rect(28, 6, { radius: 3 }), at: [880, 68], fill: palette.product }),
      text(
        { font: label, size: 15, at: [916, 76], anchor: "baseline-left", fill: palette.muted },
        "hands-on",
      ),
      shape({
        geometry: rect(28, 6, { radius: 3 }),
        at: [1020, 68],
        fill: alpha(palette.product, 0.3),
      }),
      text(
        { font: label, size: 15, at: [1056, 76], anchor: "baseline-left", fill: palette.muted },
        "waiting",
      ),
      shape({
        geometry: line([AXIS_X, 506], [AXIS_END, 506]),
        stroke: { paint: palette.muted, width: 1 },
      }),
    ]),
    ...bars,
    ...edges,
    ...ghosts,
    ...stats(
      [
        {
          big: "4",
          unit: "of 8 steps",
          sub: "step 5 started at min 11, in parallel",
          fill: palette.text,
          subFill: palette.muted,
        },
        {
          big: String(required(steps[3]).start),
          unit: "of " + totalMinutes + " min",
          sub: "when rice goes on",
          fill: palette.text,
          subFill: palette.muted,
        },
      ],
      midWindow,
      0.9,
    ),
    ...stats(
      [
        {
          big: String(totalMinutes),
          unit: "min in all",
          sub: "start to plate",
          fill: palette.text,
          subFill: palette.muted,
        },
        {
          big: String(activeMinutes),
          unit: "min hands-on",
          sub: totalMinutes - activeMinutes + " min waiting",
          fill: palette.time,
          subFill: palette.muted,
        },
        {
          big: String(cookware.length),
          unit: "pots and pans",
          sub: cookware.join(" · "),
          fill: palette.cookware,
          subFill: palette.cookware,
        },
        {
          big: String(techniques.length),
          unit: "techniques",
          sub: techniques.join(" · "),
          fill: palette.technique,
          subFill: palette.technique,
        },
      ],
      [[endAt, duration]],
      1.4,
    ),
    ...plans.flatMap((p) => [p.sentence, ...p.notes]),
    ...chips,
  ],
);
