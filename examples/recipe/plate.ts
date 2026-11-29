import {
  alpha,
  ease,
  group,
  line,
  polygon,
  rect,
  run,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Geometry, Goal, Keyframe, SceneElement, Vec } from "svjeez";
import { activeMinutes, recipe, totalMinutes } from "./recipe.ts";
import type { Step } from "./recipe.ts";
import { palette, sans, serif } from "./style.ts";
import { required } from "../required.ts";

const steps = recipe.steps;
const TOTAL = steps.length;
const PLATE = TOTAL - 1;

// Reading area: the sentence is laid out by hand so chips can sit behind product and time tokens.
const SIZE = 30;
const LINE = 52;
const LEFT = 580;
const TOP = 295;
const MEASURE = 640;
const SPACE = serif.face(400).measure(" ", SIZE);

// Tree: the same nodes at two sizes. Every node, edge and scale is a track between the two.
const LOCATOR = 0.8;
const PILL = 40;
const SHIFT = 0.9;

/** Overview and locator center of each step's node. */
const place: ReadonlyArray<readonly [Vec, Vec]> = [
  [
    [1080, 370],
    [458, 485],
  ], // soaked rice
  [
    [200, 370],
    [70, 485],
  ], // lentils
  [
    [200, 235],
    [70, 355],
  ], // dal
  [
    [1080, 235],
    [458, 355],
  ], // rice
  [
    [500, 370],
    [188, 485],
  ], // aromatics
  [
    [780, 370],
    [322, 485],
  ], // cumin ghee
  [
    [640, 235],
    [255, 355],
  ], // tadka
  [
    [640, 100],
    [255, 225],
  ], // the plate
];

/** The consumer of each step's product. The cooklang file never uses the cumin ghee, so it joins the tadka here. */
const consumer = steps.map(
  (step) =>
    steps.find((other) => other.uses.includes(step.index))?.index ?? (step.index === 5 ? 6 : null),
);
const edges = steps.flatMap((step) =>
  consumer[step.index] === null ? [] : [[step.index, required(consumer[step.index])] as const],
);

const nodeWidth = steps.map((step) => 48 + serif.face(400).measure(step.makes, 22));

// Timeline
const REVEAL = [1.5, 1.5, 0.9, 0.9, 1.7, 1.7, 0.9, 0.3];
const hold = steps.map((step) => {
  const chars = step.tokens.reduce((n, t) => n + t.text.length, 0);
  return Math.min(4.6, 2.3 + chars * 0.022);
});
const MID = 3; // the overview comes back after this step
const startAt: Array<number> = [];
const endAt: Array<number> = [];
const moves: Array<[number, "overview" | "locator"]> = [[3.8, "locator"]];
let clock = 4.9;
for (const step of steps) {
  startAt.push(clock);
  endAt.push(clock + required(hold[step.index]));
  clock += required(hold[step.index]) + 0.5;
  if (step.index === MID) {
    const out = required(endAt[MID]) + 0.4;
    moves.push([out, "overview"], [out + SHIFT + 2.4, "locator"]);
    clock = out + 2 * SHIFT + 2.6;
  }
}
const finale = required(endAt[PLATE]) + 0.4;
moves.push([finale, "overview"]);
const duration = finale + SHIFT + 5.5;

/** A value that rides between its overview and locator states on every move. */
const moving = <T>(overview: Goal<T>, locator: Goal<T>) =>
  track.keyframes<T>([
    [0, overview],
    ...moves.flatMap(([at, to], k): Array<Keyframe<T>> => [
      [at, k === 0 || required(moves[k - 1])[1] === "overview" ? overview : locator],
      [at + SHIFT, to === "overview" ? overview : locator, ease.inOut],
    ]),
  ]);

/** Opacity that is 1 while the tree is full size. */
const whileFull = (from: number) =>
  moves.reduce(
    (t, [at, to]) =>
      to === "locator" ? t.to(0, span(at, 0.3)) : t.to(1, span(at + SHIFT * 0.7, 0.4)),
    track(0).to(1, span(from, 0.5)),
  );

// ---- sentence layout ----
interface Atom {
  readonly width: number;
  readonly spaceBefore: boolean;
  readonly draw: (x: number, base: number) => Array<SceneElement>;
  readonly product?: number;
}

const atomsOf = (step: Step): Array<Atom> => {
  const atoms: Array<Atom> = [];
  let pending = false;
  const words = (
    raw: string,
    weight: number,
    italic: boolean,
    fill: typeof palette.text,
    underline: boolean,
  ) => {
    for (const part of raw.split(/(\s+)/)) {
      if (part === "") {
        continue;
      }
      if (/^\s+$/.test(part)) {
        pending = true;
        continue;
      }
      const width = serif.face(weight, italic).measure(part, SIZE);
      atoms.push({
        width,
        spaceBefore: pending,
        draw: (x, base) => [
          text(
            {
              font: serif,
              weight,
              italic,
              size: SIZE,
              fill,
              at: [x, base],
              anchor: "baseline-left",
            },
            part,
          ),
          ...(underline
            ? [shape({ geometry: rect(width, 1.5), at: [x, base + 5], fill: alpha(fill, 0.6) })]
            : []),
        ],
      });
      pending = false;
    }
  };
  for (const token of step.tokens) {
    switch (token.kind) {
      case "text":
        words(token.text, 400, false, palette.text, false);
        break;
      case "verb":
        words(token.text, 600, false, palette.verb, false);
        break;
      case "cue":
        words(token.text, 400, true, palette.cue, false);
        break;
      case "technique":
        words(token.text, 400, false, palette.technique, true);
        break;
      case "ingredient": {
        const name = serif.face(400).measure(token.text, SIZE);
        const amount = token.amount === null ? 0 : sans.face(600).measure(token.amount, 17) + 7;
        atoms.push({
          width: name + amount,
          spaceBefore: pending,
          draw: (x, base) => [
            text(
              {
                font: serif,
                size: SIZE,
                fill: palette.ingredient,
                at: [x, base],
                anchor: "baseline-left",
              },
              token.text,
            ),
            ...(token.amount === null
              ? []
              : [
                  text(
                    {
                      font: sans,
                      weight: 600,
                      size: 17,
                      fill: palette.ingredient,
                      at: [x + name + 7, base],
                      anchor: "baseline-left",
                    },
                    token.amount,
                  ),
                ]),
          ],
        });
        pending = false;
        break;
      }
      case "product": {
        const name = serif.face(400).measure(token.text, SIZE);
        const tag = "step " + (token.from + 1);
        const tagWidth = sans.face(600).measure(tag, 13);
        atoms.push({
          width: name + tagWidth + 32,
          spaceBefore: pending,
          product: token.from,
          draw: (x, base) => [
            shape({
              geometry: rect(name + tagWidth + 32, PILL, { radius: 10 }),
              at: [x, base - 29],
              fill: palette.productFill,
              stroke: { paint: alpha(palette.product, 0.5), width: 1.5 },
            }),
            text(
              {
                font: serif,
                size: SIZE,
                fill: palette.product,
                at: [x + 10, base],
                anchor: "baseline-left",
              },
              token.text,
            ),
            text(
              {
                font: sans,
                weight: 600,
                size: 13,
                fill: palette.product,
                at: [x + 20 + name, base],
                anchor: "baseline-left",
              },
              tag,
            ),
          ],
        });
        pending = false;
        break;
      }
      case "time": {
        const width = serif.face(600).measure(token.text, SIZE) + 20;
        atoms.push({
          width,
          spaceBefore: pending,
          draw: (x, base) => [
            shape({
              geometry: rect(width, PILL, { radius: 10 }),
              at: [x, base - 29],
              fill: palette.timeFill,
            }),
            text(
              {
                font: serif,
                weight: 600,
                size: SIZE,
                fill: palette.time,
                at: [x + 10, base],
                anchor: "baseline-left",
              },
              token.text,
            ),
          ],
        });
        pending = false;
        break;
      }
      case "cookware": {
        const width = serif.face(400).measure(token.text, SIZE) + 20;
        atoms.push({
          width,
          spaceBefore: pending,
          draw: (x, base) => [
            shape({
              geometry: rect(width, PILL, { radius: 10 }),
              at: [x, base - 29],
              stroke: { paint: palette.cookware, width: 1.5 },
            }),
            text(
              {
                font: serif,
                size: SIZE,
                fill: palette.cookware,
                at: [x + 10, base],
                anchor: "baseline-left",
              },
              token.text,
            ),
          ],
        });
        pending = false;
        break;
      }
    }
  }
  return atoms;
};

/** Greedy wrap that keeps atoms with no space between them (a word and its comma) together. */
const sentence = (step: Step) => {
  const units: Array<Array<Atom>> = [];
  for (const atom of atomsOf(step)) {
    if (atom.spaceBefore || units.length === 0) {
      units.push([atom]);
    } else {
      required(units.at(-1)).push(atom);
    }
  }
  const drawn: Array<SceneElement> = [];
  const sources: Array<{ from: number; x: number; y: number }> = [];
  let x = 0;
  let row = 0;
  for (const unit of units) {
    const width = unit.reduce((sum, atom) => sum + atom.width, 0);
    const lead = x === 0 ? 0 : SPACE;
    if (x > 0 && x + lead + width > MEASURE) {
      row += 1;
      x = 0;
    } else {
      x += lead;
    }
    for (const atom of unit) {
      const base = TOP + row * LINE;
      drawn.push(...atom.draw(LEFT + x, base));
      if (atom.product !== undefined) {
        sources.push({ from: atom.product, x: LEFT + x, y: base - 9 });
      }
      x += atom.width;
    }
  }
  return { drawn, sources, rows: row + 1 };
};

// ---- tree ----
const half = (step: number, at: 0 | 1) =>
  (required(nodeWidth[step]) / 2) * (at === 0 ? 1 : LOCATOR);

const treeEdge = (child: number, parent: number, at: 0 | 1) => {
  const k = at === 0 ? 1 : LOCATOR;
  const [cx, cy] = required(place[child])[at];
  const [px, py] = required(place[parent])[at];
  const top = cy - (PILL / 2) * k;
  const bottom = py + (PILL / 2) * k;
  const mid = (top + bottom) / 2;
  return line([
    [cx, top],
    [cx, mid],
    [px, mid],
    [px, bottom],
  ]);
};

const baseEdges = edges.map(([child, parent]) =>
  shape({
    geometry: moving<Geometry>(treeEdge(child, parent, 0), treeEdge(child, parent, 1)),
    stroke: { paint: palette.muted, width: 2, join: "round" },
    opacity: track(0).to(1, span(required(REVEAL[child]), 0.5)),
  }),
);

const doneEdges = edges.map(([child, parent]) =>
  shape({
    geometry: moving<Geometry>(treeEdge(child, parent, 0), treeEdge(child, parent, 1)),
    stroke: { paint: palette.product, width: 3, join: "round" },
    draw: track(0).to(1, span(required(endAt[child]), 0.7)),
  }),
);

const nodes = steps.map((step) => {
  const i = step.index;
  const w = required(nodeWidth[i]);
  const pill = rect(w, PILL, { radius: PILL / 2, anchor: "center" });
  const pulses = steps
    .filter((other) => other.uses.includes(i))
    .map((other) => required(startAt[other.index]) + 0.9);
  return group({ opacity: track(0).to(1, span(required(REVEAL[i]), 0.5)) }, [
    group(
      {
        offset: moving<Vec>(required(place[i])[0], required(place[i])[1]),
        scale: moving<number>(1, LOCATOR),
        origin: "own",
      },
      [
        shape({
          geometry: pill,
          fill: palette.surface,
          stroke: { paint: palette.muted, width: 1.5 },
        }),
        shape({
          geometry: pill,
          fill: palette.productFill,
          stroke: { paint: palette.product, width: 2 },
          opacity: track(0).to(1, span(required(endAt[i]), 0.5)),
        }),
        shape({
          geometry: pill,
          fill: palette.background,
          stroke: { paint: palette.text, width: 3.5 },
          opacity: track(0)
            .to(1, span(required(startAt[i]), 0.3))
            .to(0, span(required(endAt[i]), 0.3)),
        }),
        ...pulses.map((at) =>
          shape({
            geometry: pill,
            stroke: { paint: palette.product, width: 3 },
            opacity: track(0)
              .to(0.9, span(at, 0.1))
              .to(0, span(at + 0.1, 0.7)),
            scale: track(1).to(1.35, span(at, 0.8)),
          }),
        ),
        text(
          {
            font: sans,
            weight: 600,
            size: 15,
            fill: palette.muted,
            at: [-w / 2 + 21, 0],
            anchor: "center",
          },
          String(i + 1),
        ),
        text(
          {
            font: serif,
            size: 22,
            fill: palette.text,
            at: [-w / 2 + 38, 7],
            anchor: "baseline-left",
          },
          step.makes,
        ),
      ],
    ),
  ]);
});

/** Raw ingredients, read off the sentence: under the bottom row, beside the others. */
const raw = steps.flatMap((step) => {
  const items = step.tokens.flatMap((t) => (t.kind === "ingredient" ? [t] : []));
  if (items.length === 0) {
    return [];
  }
  const [x, y] = required(place[step.index])[0];
  const beside = y < 300;
  return [
    group(
      { opacity: whileFull(required(REVEAL[step.index]) + 0.6) },
      items.map((item, row) =>
        text(
          {
            font: sans,
            size: 15,
            fill: palette.ingredient,
            at: beside ? [x + half(step.index, 0) + 16, y] : [x, y + 38 + row * 22],
            anchor: beside ? "left" : "top",
          },
          [item.text, run({ fill: palette.muted }, " " + item.amount)],
        ),
      ),
    ),
  ];
});

// ---- numbers ----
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

const stats = [
  { x: 110, big: String(totalMinutes), unit: " min", label: "start to plate", detail: "" },
  {
    x: 380,
    big: String(activeMinutes),
    unit: " min",
    label: "hands-on, the rest is waiting",
    detail: "",
  },
  {
    x: 740,
    big: String(cookware.length),
    unit: "",
    label: "cookware",
    detail: cookware.join(" · "),
  },
  {
    x: 1000,
    big: String(techniques.length),
    unit: "",
    label: "techniques",
    detail: techniques.join(" · "),
  },
];

/** The summary row under the tree, shown when the tree is full size at the start and at the end. */
const summary = (opacity: ReturnType<typeof track<number>>) =>
  group({ opacity }, [
    shape({
      geometry: line([
        [110, 560],
        [1170, 560],
      ]),
      stroke: { paint: palette.muted, width: 1.5 },
    }),
    ...stats.flatMap((s) => [
      text(
        {
          font: serif,
          weight: 600,
          size: 48,
          fill: palette.text,
          at: [s.x, 620],
          anchor: "baseline-left",
        },
        s.big,
      ),
      ...(s.unit === ""
        ? []
        : [
            text(
              {
                font: sans,
                size: 20,
                fill: palette.muted,
                at: [s.x + serif.face(600).measure(s.big, 48) + 4, 620],
                anchor: "baseline-left",
              },
              s.unit,
            ),
          ]),
      text(
        {
          font: sans,
          weight: 600,
          size: 15,
          fill: palette.muted,
          at: [s.x, 644],
          anchor: "top-left",
        },
        s.label,
      ),
      ...(s.detail === ""
        ? []
        : [
            text(
              { font: sans, size: 15, fill: palette.text, at: [s.x, 666], anchor: "top-left" },
              s.detail,
            ),
          ]),
    ]),
  ]);

const overviewIn = required(moves[1])[0];
const halfway = group(
  {
    opacity: track(0)
      .to(1, span(overviewIn + SHIFT * 0.7, 0.4))
      .to(0, span(required(moves[2])[0], 0.3)),
  },
  [
    shape({
      geometry: line([
        [110, 560],
        [1170, 560],
      ]),
      stroke: { paint: palette.muted, width: 1.5 },
    }),
    text(
      {
        font: serif,
        weight: 600,
        size: 40,
        fill: palette.text,
        at: [110, 625],
        anchor: "baseline-left",
      },
      MID + 1 + " of " + TOTAL,
    ),
    text(
      {
        font: sans,
        size: 20,
        fill: palette.muted,
        at: [110 + serif.face(600).measure(MID + 1 + " of " + TOTAL, 40) + 8, 625],
        anchor: "baseline-left",
      },
      "steps done",
    ),
  ],
);

// ---- one step in the reading area ----
const reading = steps.map((step) => {
  const i = step.index;
  const start = required(startAt[i]);
  const end = required(endAt[i]);
  const { drawn, sources, rows } = sentence(step);

  const technique = step.tokens.find((t) => t.kind === "technique");
  const glossY = TOP + (rows - 1) * LINE + 46;
  const nameWidth = technique ? sans.face(600).measure(technique.text.toLowerCase(), 16) : 0;

  const makesY = glossY + (technique ? 44 : 14);
  const into = consumer[i];
  const makes = serif.face(400).measure(step.makes, 22) + 20;
  const makesWidth = sans.face(400).measure("makes", 17);
  const forWidth = sans.face(400).measure("for", 17);

  // A source in the bottom row runs under the tree, up the gutter, and into the gap above its chip.
  // The plate step has no lines: its three inputs sit side by side in the middle row and just pulse.
  const arrows = sources
    .filter((source) => required(place[source.from])[0][1] === 370)
    .flatMap((source) => {
      const [nx, ny] = required(place[source.from])[1];
      const gap = source.y - 26;
      const draw = track(0).to(1, span(start + 0.8, 0.7));
      const show = track(0)
        .to(1, span(start + 0.8, 0.1))
        .to(0, span(end - 0.5, 0.4));
      return [
        shape({
          geometry: line([
            [nx, ny + (PILL / 2) * LOCATOR + 2],
            [nx, ny + 38],
            [LEFT - 24, ny + 38],
            [LEFT - 24, gap],
            [source.x + 12, gap],
            [source.x + 12, source.y - 18],
          ]),
          stroke: { paint: alpha(palette.product, 0.8), width: 2, join: "round" },
          draw,
          opacity: show,
        }),
        shape({
          geometry: polygon([
            [source.x + 6, source.y - 28],
            [source.x + 18, source.y - 28],
            [source.x + 12, source.y - 17],
          ]),
          fill: palette.product,
          opacity: track(0)
            .to(1, span(start + 1.35, 0.15))
            .to(0, span(end - 0.5, 0.4)),
        }),
      ];
    });

  return {
    arrows,
    node: group(
      {
        opacity: track(0).to(1, span(start, 0.4)).to(0, span(end, 0.3)),
        offset: track<Vec>([0, 12]).to([0, 0], span(start, 0.5)),
      },
      [
        text(
          {
            font: sans,
            weight: 600,
            size: 15,
            fill: palette.muted,
            at: [LEFT, TOP - 60],
            anchor: "baseline-left",
          },
          "STEP " + (i + 1) + " OF " + TOTAL + "  ·  MINUTE " + step.start,
        ),
        ...drawn,
        ...(technique && technique.kind === "technique"
          ? [
              text(
                {
                  font: sans,
                  weight: 600,
                  size: 16,
                  fill: palette.technique,
                  at: [LEFT, glossY],
                  anchor: "baseline-left",
                },
                technique.text.toLowerCase(),
              ),
              text(
                {
                  font: sans,
                  size: 16,
                  fill: palette.muted,
                  at: [LEFT + nameWidth + 12, glossY],
                  anchor: "baseline-left",
                },
                technique.gloss,
              ),
            ]
          : []),
      ],
    ),
    makes: group(
      {
        opacity: track(0)
          .to(1, span(start + (end - start) * 0.55, 0.4))
          .to(0, span(end, 0.3)),
      },
      [
        text(
          {
            font: sans,
            size: 17,
            fill: palette.muted,
            at: [LEFT, makesY],
            anchor: "baseline-left",
          },
          "makes",
        ),
        shape({
          geometry: rect(makes, 36, { radius: 10 }),
          at: [LEFT + makesWidth + 12, makesY - 26],
          fill: palette.productFill,
        }),
        text(
          {
            font: serif,
            size: 22,
            fill: palette.product,
            at: [LEFT + makesWidth + 22, makesY],
            anchor: "baseline-left",
          },
          step.makes,
        ),
        ...(into === null || into === undefined
          ? []
          : [
              text(
                {
                  font: sans,
                  size: 17,
                  fill: palette.muted,
                  at: [LEFT + makesWidth + makes + 26, makesY],
                  anchor: "baseline-left",
                },
                "for",
              ),
              text(
                {
                  font: serif,
                  size: 22,
                  fill: palette.text,
                  at: [LEFT + makesWidth + makes + forWidth + 38, makesY],
                  anchor: "baseline-left",
                },
                required(steps[into]).makes,
              ),
            ]),
      ],
    ),
  };
});

export default scene(
  {
    size: [1280, 720],
    title: "Dal, rice and tadka, plate first",
    desc: "A recipe tree opens on the finished plate and its inputs down to raw ingredients, then shrinks into a locator while each step is read in turn. Steps that use an earlier product link back to its node, and the tree returns at the end with 38 minutes, 21 hands-on, 3 pieces of cookware and 3 techniques.",
    theme: palette,
    loop: false,
    duration,
    still: duration - 0.5,
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: palette.background }),
    ...baseEdges,
    ...doneEdges,
    ...reading.flatMap((step) => step.arrows),
    ...nodes,
    ...raw,
    summary(
      track(0)
        .to(1, span(2.4, 0.6))
        .to(0, span(required(moves[0])[0], 0.3))
        .to(1, span(finale + SHIFT * 0.7, 0.6)),
    ),
    halfway,
    ...reading.flatMap((step) => [step.node, step.makes]),
  ],
);
