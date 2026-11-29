import { ease, group, line, mix, path, rect, run, scene, shape, span, text, track } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { activeMinutes, recipe, totalMinutes } from "./recipe.ts";
import { palette, sans, serif } from "./style.ts";
import { required } from "../required.ts";

const steps = recipe.steps;
const TOTAL = steps.length;

const body = serif.face(400);
const bold = serif.face(600);
const slant = serif.face(400, true);
const label = sans.face(400);
const labelBold = sans.face(600);

// style.ts tokens that read too faint on their own fill or background.
const productInk = mix(palette.product, palette.text, 0.3);
const ruleInk = mix(palette.rule, palette.muted, 0.5);

// ---- schedule ----
const SIZE = 30;
const LINE = 54;
const LEFT = 80;
const WRAP = 800;
const FIRST = 142;

const STATIONS = ["board", "bowl", "pot", "saucepan", "small pan", "plate"] as const;
/** Where each step happens. */
const stationOf = [1, 2, 2, 3, 0, 4, 4, 5];
const SX = STATIONS.map((_, k) => 156 + k * 193.5);
const rowY = (row: number) => 546 - row * 34;

/** What sits in a step's station while it runs: products already there, products brought in, then raw ingredients. */
const contents = steps.map((step) => {
  const here = step.uses.filter((u) => stationOf[u] === stationOf[step.index]);
  const incoming = step.uses.filter((u) => stationOf[u] !== stationOf[step.index]);
  const ingredients = step.tokens.flatMap((t) => (t.kind === "ingredient" ? [t] : []));
  return { here, incoming, ingredients };
});

const OPEN = 6.2; // the opening overview holds until here
const startAt: Array<number> = [];
const endAt: Array<number> = [];
const dropAt: Array<number> = [];
const glideAt: Array<number> = [];
let clock = OPEN + 0.9;
let half = 0;
for (const step of steps) {
  const i = step.index;
  const chars = step.tokens.reduce((n, t) => n + t.text.length, 0);
  const n = required(contents[i]).ingredients.length;
  startAt[i] = clock;
  dropAt[i] = clock + 0.9;
  glideAt[i] = clock + (n === 0 ? 1.1 : 1.3 + 0.15 * n);
  endAt[i] = clock + Math.min(6.2, Math.max(4.8, 2.6 + chars * 0.026));
  clock = endAt[i] + 0.5;
  if (i === 3) {
    half = endAt[i] + 0.3;
    clock = half + 4.2;
  }
}
const collapseAt = endAt.map((t) => t - 1);
const madeAt = collapseAt.map((t) => t + 0.35);
const finale = required(endAt[TOTAL - 1]) + 0.4;
const duration = finale + 7;
const halfEnd = half + 3.7;
const halfMinute = required(steps[3]).start + required(steps[3]).active;
const consumerOf = steps.map((s) => steps.find((o) => o.uses.includes(s.index))?.index);

/** Opacity 1 inside each window, with short fades. */
const shown = (windows: ReadonlyArray<readonly [number, number]>, fadeIn = 0.3, fadeOut = 0.25) =>
  track.keyframes<number>([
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

// ---- tree (plate.ts layout) ----
const PILL = 40;
const place: ReadonlyArray<Vec> = [
  [1080, 370],
  [200, 370],
  [200, 235],
  [1080, 235],
  [500, 370],
  [780, 370],
  [640, 235],
  [640, 100],
];
const nodeWidth = steps.map((step) => 48 + body.measure(step.makes, 22));
const edges = steps.flatMap((s) =>
  consumerOf[s.index] === undefined ? [] : [[s.index, required(consumerOf[s.index])] as const],
);
const treeEdge = (child: number, parent: number, k: number, at: (p: Vec) => Vec) => {
  const [cx, cy] = required(place[child]);
  const [px, py] = required(place[parent]);
  const top = cy - PILL / 2;
  const bottom = py + PILL / 2;
  const mid = (top + bottom) / 2;
  void k;
  return line([at([cx, top]), at([cx, mid]), at([px, mid]), at([px, bottom])]);
};
const fullWindows = [
  [0.3, OPEN],
  [half, halfEnd],
  [finale, duration],
] as const;

const tree = group({ opacity: shown(fullWindows, 0.4, 0.3) }, [
  ...edges.map(([child, parent]) =>
    shape({
      geometry: treeEdge(child, parent, 1, (p) => p),
      stroke: { paint: palette.muted, width: 2, join: "round" },
    }),
  ),
  ...edges.map(([child, parent]) =>
    shape({
      geometry: treeEdge(child, parent, 1, (p) => p),
      stroke: { paint: palette.product, width: 3, join: "round" },
      opacity: track(0).set(1, span(required(madeAt[child]))),
    }),
  ),
  ...steps.map((step) => {
    const i = step.index;
    const w = required(nodeWidth[i]);
    const pill = rect(w, PILL, { radius: PILL / 2, anchor: "center" });
    return group({ offset: required(place[i]) }, [
      shape({
        geometry: pill,
        fill: palette.surface,
        stroke: { paint: palette.muted, width: 1.5 },
      }),
      shape({
        geometry: pill,
        fill: palette.productFill,
        stroke: { paint: palette.product, width: 2 },
        opacity: track(0).set(1, span(required(madeAt[i]))),
      }),
      text(
        { font: labelBold, size: 15, fill: palette.muted, at: [-w / 2 + 21, 0], anchor: "center" },
        String(i + 1),
      ),
      text(
        { font: body, size: 22, fill: palette.text, at: [-w / 2 + 38, 7], anchor: "baseline-left" },
        step.makes,
      ),
    ]);
  }),
]);

/** Raw ingredients beside the tree's nodes, only with the summary. */
const raw = group(
  {
    opacity: shown(
      [
        [1.2, OPEN],
        [finale + 0.6, duration],
      ],
      0.4,
      0.3,
    ),
  },
  steps.flatMap((step) => {
    const items = required(contents[step.index]).ingredients;
    const [x, y] = required(place[step.index]);
    const beside = y < 300;
    return items.map((item, row) =>
      text(
        {
          font: label,
          size: 15,
          fill: palette.ingredient,
          at: beside ? [x + required(nodeWidth[step.index]) / 2 + 16, y] : [x, y + 38 + row * 22],
          anchor: beside ? "left" : "top",
        },
        [item.text, run({ fill: palette.muted }, " " + item.amount)],
      ),
    );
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
const stats = [
  {
    x: 110,
    big: String(totalMinutes),
    unit: " min",
    label: "start to plate",
    detail: "",
    fill: palette.text,
  },
  {
    x: 380,
    big: String(activeMinutes),
    unit: " min",
    label: "hands-on, the rest is waiting",
    detail: "",
    fill: palette.time,
  },
  {
    x: 740,
    big: String(cookware.length),
    unit: "",
    label: "cookware",
    detail: cookware.join(" · "),
    fill: palette.cookware,
  },
  {
    x: 1000,
    big: String(techniques.length),
    unit: "",
    label: "techniques",
    detail: techniques.join(" · "),
    fill: palette.technique,
  },
];
const summary = group(
  {
    opacity: shown(
      [
        [1.8, OPEN],
        [finale + 1, duration],
      ],
      0.5,
      0.3,
    ),
  },
  [
    shape({
      geometry: line([
        [110, 560],
        [1170, 560],
      ]),
      stroke: { paint: ruleInk, width: 1.5 },
    }),
    ...stats.flatMap((s) => [
      text({ font: bold, size: 48, fill: s.fill, at: [s.x, 620], anchor: "baseline-left" }, s.big),
      ...(s.unit === ""
        ? []
        : [
            text(
              {
                font: label,
                size: 20,
                fill: palette.muted,
                at: [s.x + bold.measure(s.big, 48) + 4, 620],
                anchor: "baseline-left",
              },
              s.unit,
            ),
          ]),
      text(
        { font: labelBold, size: 15, fill: palette.muted, at: [s.x, 644], anchor: "top-left" },
        s.label,
      ),
      ...(s.detail === ""
        ? []
        : [
            text(
              { font: label, size: 15, fill: s.fill, at: [s.x, 666], anchor: "top-left" },
              s.detail,
            ),
          ]),
    ]),
  ],
);

// ---- locator: the same tree, small, in the top-right corner ----
const LOC = 0.3;
const locAt = (p: Vec): Vec => [1240 - 1156 * LOC + p[0] * LOC, 30 - 80 * LOC + p[1] * LOC];
const locator = group(
  {
    opacity: shown(
      [
        [OPEN, half],
        [halfEnd, finale],
      ],
      0.3,
      0.2,
    ),
  },
  [
    ...edges.map(([child, parent]) =>
      shape({
        geometry: treeEdge(child, parent, LOC, locAt),
        stroke: { paint: ruleInk, width: 1.5, join: "round" },
      }),
    ),
    ...edges.map(([child, parent]) =>
      shape({
        geometry: treeEdge(child, parent, LOC, locAt),
        stroke: { paint: palette.product, width: 1.5, join: "round" },
        opacity: track(0).set(1, span(required(madeAt[child]))),
      }),
    ),
    ...steps.map((step) => {
      const i = step.index;
      const pill = rect(required(nodeWidth[i]) * LOC, 13, { radius: 6.5, anchor: "center" });
      return group({ offset: locAt(required(place[i])) }, [
        shape({ geometry: pill, fill: palette.surface, stroke: { paint: ruleInk, width: 1.2 } }),
        shape({
          geometry: pill,
          fill: palette.product,
          opacity: track(0).set(1, span(required(madeAt[i]))),
        }),
        shape({
          geometry: pill,
          stroke: { paint: palette.text, width: 2.5 },
          opacity: track(0)
            .set(1, span(required(startAt[i])))
            .set(0, span(required(madeAt[i]))),
        }),
      ]);
    }),
  ],
);

// ---- stations ----
const vessel: Record<(typeof STATIONS)[number], Array<SceneElement>> = {
  board: [
    shape({
      geometry: rect(164, 14, { radius: 4, anchor: "center" }),
      offset: [0, 569],
      stroke: { paint: palette.cookware, width: 1.5 },
    }),
  ],
  bowl: [
    shape({
      geometry: path()
        .moveTo([-88, 500])
        .curveTo([-88, 562], [-46, 580], [0, 580])
        .curveTo([46, 580], [88, 562], [88, 500]),
      stroke: { paint: palette.cookware, width: 2, cap: "round" },
    }),
  ],
  pot: [
    shape({
      geometry: line([
        [-74, 436],
        [-74, 576],
        [74, 576],
        [74, 436],
      ]),
      stroke: { paint: palette.cookware, width: 2, join: "round", cap: "round" },
    }),
    shape({
      geometry: line([-74, 452], [-88, 452]),
      stroke: { paint: palette.cookware, width: 4, cap: "round" },
    }),
    shape({
      geometry: line([74, 452], [88, 452]),
      stroke: { paint: palette.cookware, width: 4, cap: "round" },
    }),
  ],
  saucepan: [
    shape({
      geometry: line([
        [-64, 492],
        [-64, 576],
        [64, 576],
        [64, 492],
      ]),
      stroke: { paint: palette.cookware, width: 2, join: "round", cap: "round" },
    }),
    shape({
      geometry: line([64, 506], [94, 498]),
      stroke: { paint: palette.cookware, width: 4, cap: "round" },
    }),
  ],
  "small pan": [
    shape({
      geometry: line([
        [-64, 530],
        [-64, 576],
        [64, 576],
        [64, 530],
      ]),
      stroke: { paint: palette.cookware, width: 2, join: "round", cap: "round" },
    }),
    shape({
      geometry: line([64, 544], [94, 536]),
      stroke: { paint: palette.cookware, width: 4, cap: "round" },
    }),
  ],
  plate: [
    shape({
      geometry: rect(168, 10, { radius: 5, anchor: "center" }),
      offset: [0, 571],
      stroke: { paint: palette.cookware, width: 1.5 },
    }),
  ],
};

const stationWindows = [[OPEN + 0.3, finale]] as const;
const stationsOut = finale;
const involved = (k: number, i: number) =>
  stationOf[i] === k || required(steps[i]).uses.some((u) => stationOf[u] === k);

const stations = STATIONS.map((name, k) => {
  const levels: Array<[number, number]> = [
    [0, 0.35],
    [required(startAt[0]) - 0.01, 0.35],
  ];
  for (const step of steps) {
    levels.push([required(startAt[step.index]), involved(k, step.index) ? 1 : 0.35]);
    if (step.index === 3) {
      levels.push([half, 1], [halfEnd, 0.35]);
    }
  }
  return group({ offset: [required(SX[k]), 0], opacity: shown(stationWindows, 0.3, 0.3) }, [
    shape({
      geometry: rect(184, 236, { radius: 14, anchor: "center" }),
      offset: [0, 520],
      fill: palette.surface,
      opacity: shown(
        steps.flatMap((s) =>
          stationOf[s.index] === k
            ? [[required(startAt[s.index]), required(endAt[s.index])] as const]
            : [],
        ),
        0.2,
        0.2,
      ),
    }),
    group(
      {
        opacity: track.keyframes(
          levels.map(([t, v]): [number, number, typeof ease.linear] => [t, v, ease.steps(1)]),
        ),
      },
      vessel[name],
    ),
    text({ font: labelBold, size: 16, fill: palette.text, at: [0, 606], anchor: "baseline" }, name),
  ]);
});

/** "dal · 14 min left" under each station holding something that is still cooking. */
const phases = [
  ...steps.map((s) => ({
    from: required(startAt[s.index]),
    to: required(endAt[s.index]),
    minute: s.start,
    step: s.index,
  })),
  { from: half, to: halfEnd - 0.5, minute: halfMinute, step: 3.5 },
];
const countdowns = phases.flatMap((phase) =>
  steps.flatMap((s) => {
    const j = s.index;
    const c = consumerOf[j];
    if (j >= phase.step || (c !== undefined && c <= phase.step)) {
      return [];
    }
    const left = Math.max(0, Math.min(s.wait, s.start + s.active + s.wait - phase.minute));
    return [
      text(
        {
          font: labelBold,
          size: 15,
          fill: left > 0 ? palette.time : palette.product,
          at: [required(SX[required(stationOf[j])]), 630],
          anchor: "baseline",
          opacity: shown([[phase.from + 0.1, phase.to]], 0.2, 0.2),
        },
        s.makes + " · " + (left > 0 ? left + " min left" : "ready"),
      ),
    ];
  }),
);

// Ingredients arrive in their step's station; everything there fades when the step's product appears.
const ingredientItems = steps.flatMap((step) => {
  const i = step.index;
  const { here, incoming, ingredients } = required(contents[i]);
  return ingredients.map((item, k) => {
    const at = required(dropAt[i]) + k * 0.15;
    return group(
      {
        offset: [required(SX[required(stationOf[i])]), rowY(here.length + incoming.length + k)],
        opacity: track(0)
          .to(1, span(at, 0.3))
          .to(0, span(required(collapseAt[i]), 0.3), { curve: ease.in }),
      },
      [
        group({ offset: track<Vec>([0, -10]).to([0, 0], span(at, 0.3)) }, [
          text({ font: label, size: 17, fill: palette.ingredient, at: [0, 0], anchor: "center" }, [
            run({ font: labelBold }, item.amount + " "),
            item.text,
          ]),
        ]),
      ],
    );
  });
});

// A product appears in its station, waits there, and travels to the station of the step that uses it.
const productChips = steps.map((step) => {
  const j = step.index;
  const c = consumerOf[j];
  const home: Vec = [required(SX[required(stationOf[j])]), rowY(0)];
  const w = body.measure(step.makes, 20) + 20;
  const frames: Array<[number, Vec, typeof ease.out?]> = [[0, home]];
  let gone = stationsOut;
  let lift = track<Vec>([0, 0]);
  if (c !== undefined) {
    const k = required(contents[c]).incoming.indexOf(j);
    if (k >= 0) {
      const t = required(glideAt[c]) + k * 0.35;
      const target: Vec = [
        required(SX[required(stationOf[c])]),
        rowY(required(contents[c]).here.length + k),
      ];
      frames.push([t, home], [t + 0.9, target, ease.inOut]);
      // Up and over the stations in between, not through them.
      lift = track<Vec>([0, 0])
        .to([0, Math.min(0, 396 - Math.min(home[1], target[1]))], span(t, 0.45))
        .to([0, 0], span(t + 0.45, 0.45), { curve: ease.in });
    }
    gone = required(collapseAt[c]);
  }
  return group(
    {
      offset: track.keyframes(frames),
      opacity: track(0)
        .to(1, span(required(madeAt[j]), 0.35))
        .to(0, span(gone, 0.3), { curve: ease.in }),
    },
    [
      group({ offset: lift }, [
        shape({
          geometry: rect(w, 30, { radius: 8, anchor: "center" }),
          fill: palette.productFill,
        }),
        text({ font: body, size: 20, fill: productInk, at: [0, 0], anchor: "center" }, step.makes),
      ]),
    ],
  );
});

// ---- sentences ----
interface Atom {
  readonly w: number;
  readonly space?: true;
  readonly node: (x: number, y: number) => Array<SceneElement>;
}

const sentences = steps.map((step) => {
  const i = step.index;
  const a = required(startAt[i]);
  const gap = body.measure(" ", SIZE);
  const atoms: Array<Atom> = [];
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
                          geometry: line([x + 2, y + 8], [x + w, y + 8]),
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
      const amountW = token.amount ? labelBold.measure(token.amount, 18) + 6 : 0;
      atoms.push({
        w: amountW + body.measure(token.text, SIZE),
        node: (x, y) => [
          ...(token.amount
            ? [
                text(
                  {
                    font: labelBold,
                    size: 18,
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
      });
    } else if (token.kind === "product") {
      const name = body.measure(token.text, SIZE);
      const tag = "step " + (token.from + 1);
      const w = name + labelBold.measure(tag, 13) + 32;
      const k = required(contents[i]).incoming.indexOf(token.from);
      const lit = k >= 0 ? required(glideAt[i]) + k * 0.35 : required(glideAt[i]);
      atoms.push({
        w,
        node: (x, y) => [
          shape({
            geometry: rect(w, 42, { radius: 10 }),
            at: [x, y - 31],
            fill: palette.productFill,
          }),
          // Outlined from the moment the product sets off from its station.
          shape({
            geometry: rect(w, 42, { radius: 10 }),
            at: [x, y - 31],
            stroke: { paint: palette.product, width: 2 },
            opacity: track(0).set(1, span(lit)),
          }),
          text(
            { font: body, size: SIZE, at: [x + 10, y], anchor: "baseline-left", fill: productInk },
            token.text,
          ),
          text(
            {
              font: labelBold,
              size: 13,
              at: [x + 20 + name, y],
              anchor: "baseline-left",
              fill: productInk,
            },
            tag,
          ),
        ],
      });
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
          // A minute is 5px, so 20 minutes is four times as long as 5.
          shape({
            geometry: rect(Math.max(4, token.minutes * 5), 4, { radius: 2 }),
            at: [x, y + 15],
            fill: palette.time,
          }),
        ],
      });
    }
  }

  // Greedy wrap; atoms with no space between them (a word and its comma) stay together.
  const units: Array<Array<Atom>> = [];
  let spaced = true;
  for (const atom of atoms) {
    if (atom.space) {
      spaced = true;
    } else if (spaced || units.length === 0) {
      units.push([atom]);
      spaced = false;
    } else {
      required(units.at(-1)).push(atom);
    }
  }
  const nodes: Array<SceneElement> = [];
  let x = 0;
  let row = 0;
  for (const unit of units) {
    const w = unit.reduce((sum, u) => sum + u.w, 0);
    if (x > 0 && x + gap + w > WRAP) {
      row += 1;
      x = 0;
    } else if (x > 0) {
      x += gap;
    }
    for (const atom of unit) {
      nodes.push(...atom.node(LEFT + x, FIRST + row * LINE));
      x += atom.w;
    }
  }
  const technique = step.tokens.find((t) => t.kind === "technique");
  return group(
    {
      opacity: track(0)
        .to(1, span(a, 0.35))
        .to(0, span(required(endAt[i]), 0.3), { curve: ease.in }),
    },
    [
      text(
        { font: label, size: 17, at: [LEFT, 70], anchor: "baseline-left", fill: palette.muted },
        [
          run({ font: labelBold, fill: palette.text }, "Step " + (i + 1) + " of " + TOTAL),
          "  ·  minute " + step.start,
        ],
      ),
      ...nodes,
      ...(technique && technique.kind === "technique"
        ? [
            text(
              {
                font: label,
                size: 17,
                at: [LEFT, FIRST + row * LINE + 56],
                anchor: "baseline-left",
                fill: palette.muted,
              },
              [
                run({ font: labelBold, fill: palette.technique }, technique.text.toLowerCase()),
                "  " + technique.gloss,
              ],
            ),
          ]
        : []),
    ],
  );
});

const halfway = group({ opacity: shown([[half + 0.3, halfEnd - 0.5]], 0.3, 0.25) }, [
  text(
    { font: bold, size: 26, at: [LEFT, 684], anchor: "baseline-left", fill: palette.text },
    "4 of 8 steps",
  ),
  text(
    {
      font: label,
      size: 20,
      at: [LEFT + bold.measure("4 of 8 steps", 26) + 8, 684],
      anchor: "baseline-left",
      fill: palette.muted,
    },
    "·  minute " + halfMinute + "  ·  rice and dal now cook on their own",
  ),
]);

export default scene(
  {
    size: [1280, 720],
    title: "Dal, rice and tadka, step by step",
    desc: "Opens on the dish as a tree of what feeds what, with 38 minutes start to plate, 21 hands-on, 3 cookware and 3 techniques. Then each of the 8 steps is read one at a time above a row of stations (board, bowl, pot, saucepan, small pan, plate): ingredients arrive in the step's station, products of earlier steps travel in from where they were made, and waiting pots count down. A corner locator marks the current step; the tree returns after step 4 and at the end.",
    duration,
    theme: palette,
    loop: false,
    still: duration - 0.2,
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: palette.background }),
    tree,
    raw,
    summary,
    locator,
    ...stations,
    ...countdowns,
    ...ingredientItems,
    ...productChips,
    ...sentences,
    halfway,
  ],
);
