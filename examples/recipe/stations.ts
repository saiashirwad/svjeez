import { alpha, ease, group, line, rect, scene, shape, span, text, track } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { activeMinutes, recipe, totalMinutes } from "./recipe.ts";
import type { Step } from "./recipe.ts";
import { palette, sans, serif } from "./style.ts";
import { required } from "../required.ts";

const steps = recipe.steps;

// The film plays steps by the minute they start, so the clock only moves forward.
const order = [...steps].sort((a, b) => a.start - b.start);
const pos = steps.map((step) => order.indexOf(step));

// ---- stations: one per place things happen, laid out so every product moves to a neighbour ----
const stations = ["bowl", "saucepan", "plate", "pot", "small pan", "board"];

/** Where a step happens: its cookware, else the station of the product it continues, else the board, bowl or plate. */
const stationOf = (step: Step): string => {
  const pan = step.tokens.find((t) => t.kind === "cookware");
  if (pan) {
    return pan.text;
  }
  if (step.lane === "board") {
    return "board";
  }
  if (step.index === steps.length - 1) {
    return "plate";
  }
  const same = step.uses.find((u) => required(steps[u]).lane === step.lane);
  return same === undefined ? "bowl" : stationOf(required(steps[same]));
};

const SW = 184;
const SG = (1184 - stations.length * SW) / (stations.length - 1);
const SY = 268;
const SH = 300;
const ROWS = 5;
const PITCH = 46;
const CW = SW - 24;
const CH = 38;
const MOVE = 0.9;
const DIM = 0.55;
const stationX = (name: string) => 48 + stations.indexOf(name) * (SW + SG);
const slot = (name: string, row: number): Vec => [stationX(name) + 12, SY + 52 + row * PITCH];

// ---- simulate the kitchen: what sits in each station, when it arrives, moves and is used up ----
interface Chip {
  readonly label: string;
  readonly amount: string | null;
  readonly kind: "ingredient" | "product";
  readonly tin: number;
  tout: number | null;
  station: string;
  row: number;
  home: { station: string; row: number };
  readonly moves: Array<{ t: number; station: string; row: number }>;
}

const chips: Array<Chip> = [];
const occupied: Record<string, Array<Chip | null>> = Object.fromEntries(
  stations.map((name) => [name, Array.from({ length: ROWS }, () => null)]),
);

const place = (chip: Chip, station: string) => {
  const rows = required(occupied[station]);
  const row = rows.indexOf(null);
  if (row < 0) {
    throw new Error("station " + station + " is full");
  }
  rows[row] = chip;
  chip.station = station;
  chip.row = row;
};

const release = (chip: Chip) => {
  required(occupied[chip.station])[chip.row] = null;
};

const make = (
  label: string,
  amount: string | null,
  kind: Chip["kind"],
  station: string,
  tin: number,
) => {
  const chip: Chip = {
    label,
    amount,
    kind,
    tin,
    tout: null,
    station,
    row: 0,
    home: { station, row: 0 },
    moves: [],
  };
  place(chip, station);
  chip.home = { station, row: chip.row };
  chips.push(chip);
  return chip;
};

const send = (chip: Chip, station: string, t: number) => {
  release(chip);
  place(chip, station);
  chip.moves.push({ t, station, row: chip.row });
};

const made: Array<Chip> = [];
const pulses: Array<{ step: number; from: number; t: number }> = [];
const T: Array<number> = [];
const E: Array<number> = [];
let midAt = 0;
let clock = 0.8;

order.forEach((step, p) => {
  const start = clock;
  const where = stationOf(step);
  const chars = step.tokens.reduce((n, t) => n + t.text.length, 0);
  const read = Math.min(4.6, 2.6 + chars * 0.024);
  let t = start + 0.5;
  let end: number;

  if (p === order.length - 1) {
    // Temper: the tadka is poured over the dal where it sits, then dal and rice go to the plate.
    const dal = required(step.uses.find((u) => required(steps[u]).lane === step.lane));
    const poured = required(step.uses.find((u) => required(steps[u]).lane === "tadka"));
    send(required(made[poured]), stationOf(required(steps[dal])), t);
    pulses.push({ step: step.index, from: poured, t });
    const pour = t + MOVE + 0.5;
    for (const chip of [required(made[poured]), required(made[dal])]) {
      chip.tout = pour;
      release(chip);
    }
    made[dal] = make(
      "dal with tadka",
      null,
      "product",
      stationOf(required(steps[dal])),
      pour + 0.4,
    );
    t = pour + 2;
    step.uses
      .filter((u) => u !== poured)
      .forEach((u, k) => {
        send(required(made[u]), where, t + k * 0.15);
        pulses.push({ step: step.index, from: u, t: t + k * 0.15 });
      });
    end = t + MOVE + 1.6;
  } else {
    let moved = 0;
    step.uses.forEach((u) => {
      if (required(made[u]).station !== where) {
        send(required(made[u]), where, t + moved * 0.15);
        pulses.push({ step: step.index, from: u, t: t + moved * 0.15 });
        moved += 1;
      } else {
        pulses.push({ step: step.index, from: u, t });
      }
    });
    if (moved > 0) {
      t += MOVE + 0.3;
    }
    const raw = step.tokens.flatMap((tok) => (tok.kind === "ingredient" ? [tok] : []));
    raw.forEach((tok, k) => make(tok.text, tok.amount, "ingredient", where, t + k * 0.25));
    if (raw.length > 0) {
      t += raw.length * 0.25 + 0.4;
    }
    const merge = t + 0.4;
    for (const chip of required(occupied[where])) {
      if (chip === null) {
        continue;
      }
      chip.tout = merge;
      release(chip);
    }
    made[step.index] = make(step.makes, null, "product", where, merge + 0.4);
    end = merge + 2;
  }

  T.push(start);
  E.push(start + Math.max(read, end - start));
  clock = required(E[p]) + 0.5;
  if (p === 3) {
    midAt = required(E[p]) + 0.4;
    clock = midAt + 5;
  }
});

const finale = required(E[order.length - 1]) + 0.5;
const summaryAt = finale + 1.8;
const duration = summaryAt + 5.5;

// ---- phases: the stretch of film each step, the midway pause and the finale own ----
interface Phase {
  readonly at: number;
  readonly end: number;
  /** Steps done when the phase's countdowns are read, and the minute they are read at. */
  readonly p: number;
  readonly m: number;
  readonly level: (station: string) => number;
  readonly active: string | null;
  readonly counts: boolean;
}

const phases: Array<Phase> = [];
order.forEach((step, p) => {
  const involved = new Set([
    stationOf(step),
    ...step.uses.map((u) => stationOf(required(steps[u]))),
  ]);
  phases.push({
    at: required(T[p]),
    end: required(E[p]),
    p,
    m: step.start,
    level: (s) => (involved.has(s) ? 1 : DIM),
    active: stationOf(step),
    counts: true,
  });
  if (p === 3) {
    phases.push({
      at: midAt,
      end: midAt + 4.8,
      p,
      m: required(order[4]).start,
      level: () => 1,
      active: null,
      counts: true,
    });
  }
});
phases.push({
  at: finale,
  end: Infinity,
  p: order.length - 1,
  m: totalMinutes,
  level: (s) => (s === "plate" ? 1 : 0),
  active: null,
  counts: false,
});

/** Opacity that steps to each phase's level as the phase begins. */
const levelTrack = (levels: Array<number>) =>
  levels.every((v) => v === levels[0])
    ? required(levels[0])
    : levels.reduce(
        (t, v, k) =>
          k === 0 || v === levels[k - 1] ? t : t.to(v, span(required(phases[k]).at, 0.35)),
        track(required(levels[0])),
      );

/** The countdown a station shows: the waiting product it holds, minutes left at minute m. */
const countdown = (station: string, p: number, m: number) => {
  const used = (i: number) => steps.some((o) => o.uses.includes(i) && required(pos[o.index]) <= p);
  const holding = order
    .slice(0, p + 1)
    .filter((s) => stationOf(s) === station && s.wait > 0 && !used(s.index));
  const s = holding.at(-1);
  if (s === undefined) {
    return null;
  }
  return {
    left: Math.max(0, s.start + s.active + s.wait - Math.max(m, s.start + s.active)),
    wait: s.wait,
  };
};

// ---- sentence layout: set word by word so chips can sit behind product and time tokens ----
const SIZE = 30;
const LINE = 46;
const LEFT = 48;
const TOP = 88;
const MEASURE = 1184;
const PILL = 40;
const SPACE = serif.face(400).measure(" ", SIZE);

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
        const tag = stationOf(required(steps[token.from]));
        const tagWidth = sans.face(600).measure(tag, 14);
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
                size: 14,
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
  const sources: Array<{ from: number; x: number; base: number; width: number }> = [];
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
        sources.push({ from: atom.product, x: LEFT + x, base, width: atom.width });
      }
      x += atom.width;
    }
  }
  return { drawn, sources, rows: row + 1 };
};

const reading = order.map((step, p) => {
  const { drawn, sources, rows } = sentence(step);
  const technique = step.tokens.find((t) => t.kind === "technique");
  const glossY = TOP + (rows - 1) * LINE + 42;
  return group(
    {
      opacity: track(0)
        .to(1, span(required(T[p]), 0.4))
        .to(0, span(required(E[p]), 0.3)),
      offset: track<Vec>([0, 12]).to([0, 0], span(required(T[p]), 0.5)),
    },
    [
      text(
        {
          font: sans,
          weight: 600,
          size: 15,
          fill: palette.muted,
          at: [LEFT, 40],
          anchor: "baseline-left",
        },
        "STEP " + (p + 1) + " OF " + steps.length + "  ·  MINUTE " + step.start,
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
                at: [LEFT + sans.face(600).measure(technique.text.toLowerCase(), 16) + 12, glossY],
                anchor: "baseline-left",
              },
              technique.gloss,
            ),
          ]
        : []),
      // A ring on the product token when its chip leaves its station below.
      ...pulses
        .filter((pulse) => pulse.step === step.index)
        .flatMap((pulse) => {
          const source = sources.find((s) => s.from === pulse.from);
          if (!source) {
            return [];
          }
          return [
            shape({
              geometry: rect(source.width + 8, PILL + 8, { radius: 12 }),
              at: [source.x - 4, source.base - 33],
              stroke: { paint: palette.product, width: 2.5 },
              opacity: track(0)
                .to(1, span(pulse.t, 0.2))
                .to(0, span(pulse.t + 0.3, 0.9)),
            }),
          ];
        }),
    ],
  );
});

// ---- stations ----
const stationNodes = stations.flatMap((name) => {
  const x = stationX(name);
  const level = levelTrack(phases.map((ph) => ph.level(name)));
  const frame = group({ opacity: level }, [
    shape({ geometry: rect(SW, SH, { radius: 16 }), at: [x, SY], fill: palette.surface }),
    text(
      {
        font: serif,
        weight: 600,
        size: 21,
        fill: palette.cookware,
        at: [x + 14, SY + 30],
        anchor: "baseline-left",
      },
      name,
    ),
    ...phases.flatMap((ph) =>
      ph.active === name
        ? [
            shape({
              geometry: rect(SW, SH, { radius: 16 }),
              at: [x, SY],
              stroke: { paint: palette.text, width: 2 },
              opacity: track(0).to(1, span(ph.at, 0.3)).to(0, span(ph.end, 0.3)),
            }),
          ]
        : [],
    ),
  ]);
  const counts = phases.flatMap((ph) => {
    const c = ph.counts ? countdown(name, ph.p, ph.m) : null;
    if (c === null) {
      return [];
    }
    return [
      group({ opacity: track(0).to(1, span(ph.at, 0.3)).to(0, span(ph.end, 0.3)) }, [
        text(
          {
            font: sans,
            weight: 600,
            size: 18,
            fill: c.left > 0 ? palette.time : palette.product,
            at: [x + 14, SY + SH - 34],
            anchor: "baseline-left",
          },
          c.left > 0 ? c.left + " min left" : "ready",
        ),
        ...(c.left > 0
          ? [
              shape({
                geometry: rect(CW, 6, { radius: 3 }),
                at: [x + 12, SY + SH - 22],
                fill: palette.timeFill,
              }),
              shape({
                geometry: rect((CW * c.left) / c.wait, 6, { radius: 3 }),
                at: [x + 12, SY + SH - 22],
                fill: palette.time,
              }),
            ]
          : []),
      ]),
    ];
  });
  return [frame, ...counts];
});

const chipNodes = chips.map((chip) => {
  const stationAt = (t: number) =>
    chip.moves.filter((m) => m.t < t).at(-1)?.station ?? chip.home.station;
  const level = levelTrack(
    phases.map((ph) =>
      chip.moves.some((m) => m.t >= ph.at && m.t < ph.end) ? 1 : ph.level(stationAt(ph.at)),
    ),
  );
  const product = chip.kind === "product";
  const home = slot(chip.home.station, chip.home.row);
  const where = chip.moves.reduce(
    (t, m) => t.to(slot(m.station, m.row), span(m.t, MOVE), { curve: ease.inOut }),
    track<Vec>(home),
  );
  const life =
    chip.tout === null
      ? track(0).to(1, span(chip.tin, 0.35))
      : track(0).to(1, span(chip.tin, 0.35)).to(0, span(chip.tout, 0.3));
  return group({ opacity: level }, [
    group({ offset: chip.moves.length > 0 ? where : home }, [
      group(
        {
          opacity: life,
          offset: product ? [0, 0] : track<Vec>([0, -16]).to([0, 0], span(chip.tin, 0.4)),
        },
        [
          shape({
            geometry: rect(CW, CH, { radius: 10 }),
            fill: product ? palette.productFill : palette.background,
            stroke: {
              paint: alpha(product ? palette.product : palette.ingredient, 0.55),
              width: 1.5,
            },
          }),
          text(
            {
              font: serif,
              size: 20,
              fill: product ? palette.product : palette.ingredient,
              at: [10, 25],
              anchor: "baseline-left",
            },
            chip.label,
          ),
          ...(chip.amount === null
            ? []
            : [
                text(
                  {
                    font: sans,
                    weight: 600,
                    size: 13,
                    fill: palette.muted,
                    at: [CW - 10, 24],
                    anchor: "baseline-right",
                  },
                  chip.amount,
                ),
              ]),
        ],
      ),
    ]),
  ]);
});

const plateShift = 640 - (stationX("plate") + SW / 2);
const row = group(
  {
    offset: track<Vec>([0, 0]).to([plateShift, 0], span(finale + 0.7, 0.9), { curve: ease.inOut }),
  },
  [stationNodes, chipNodes],
);

// ---- the recipe at a glance: a rail of products that fills in as steps finish, and rises midway ----
const RAIL_H = 38;
const railWidths = order.map((s) => serif.face(400).measure(s.makes, 20) + 24);
const railX = railWidths.map((_, k) => railWidths.slice(0, k).reduce((sum, w) => sum + w + 8, 0));
const railWidth = required(railX.at(-1)) + required(railWidths.at(-1));
const railScale = Math.min(1.5, 1184 / railWidth);

const rail = group(
  {
    origin: { own: [0, 0] },
    offset: track<Vec>([48, 648])
      .to([48, 52], span(midAt, 0.8), { curve: ease.inOut })
      .to([48, 648], span(midAt + 4, 0.8), { curve: ease.inOut }),
    scale: track(1)
      .to(railScale, span(midAt, 0.8), { curve: ease.inOut })
      .to(1, span(midAt + 4, 0.8), { curve: ease.inOut }),
  },
  order.map((step, k) => {
    const pill = rect(required(railWidths[k]), RAIL_H, { radius: 10 });
    return group({ offset: [required(railX[k]), 0] }, [
      shape({
        geometry: pill,
        fill: palette.surface,
        stroke: { paint: alpha(palette.muted, 0.9), width: 1.5 },
      }),
      shape({
        geometry: pill,
        fill: palette.productFill,
        stroke: { paint: palette.product, width: 1.5 },
        opacity: track(0).to(1, span(required(E[k]), 0.5)),
      }),
      shape({
        geometry: pill,
        stroke: { paint: palette.text, width: 2.5 },
        opacity: track(0)
          .to(1, span(required(T[k]), 0.3))
          .to(0, span(required(E[k]), 0.3)),
      }),
      text(
        {
          font: serif,
          size: 20,
          fill: palette.text,
          at: [12, RAIL_H / 2 + 7],
          anchor: "baseline-left",
        },
        step.makes,
      ),
    ]);
  }),
);

const halfway = group(
  {
    opacity: track(0)
      .to(1, span(midAt + 0.7, 0.4))
      .to(0, span(midAt + 3.8, 0.3)),
  },
  [
    text(
      {
        font: serif,
        weight: 600,
        size: 40,
        fill: palette.text,
        at: [48, 168],
        anchor: "baseline-left",
      },
      "4 of " + steps.length + " steps done",
    ),
    text(
      {
        font: sans,
        size: 20,
        fill: palette.muted,
        at: [48 + serif.face(600).measure("4 of " + steps.length + " steps done", 40) + 16, 168],
        anchor: "baseline-left",
      },
      "minute " + required(order[4]).start + " of " + totalMinutes,
    ),
  ],
);

// ---- summary above the finished plate ----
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

const summary = group(
  {
    opacity: track(0).to(1, span(summaryAt, 0.5)),
    offset: track<Vec>([0, 8]).to([0, 0], span(summaryAt, 0.5)),
  },
  [
    { x: 48, big: totalMinutes + " min", label: "start to plate", detail: "", color: palette.text },
    {
      x: 340,
      big: activeMinutes + " min",
      label: "hands-on",
      detail: totalMinutes - activeMinutes + " min is waiting",
      color: palette.product,
    },
    {
      x: 680,
      big: String(cookware.length),
      label: "cookware",
      detail: cookware.join(", "),
      color: palette.cookware,
    },
    {
      x: 980,
      big: String(techniques.length),
      label: "techniques",
      detail: techniques.join(", "),
      color: palette.technique,
    },
  ].flatMap((column) => [
    text(
      {
        font: serif,
        weight: 600,
        size: 60,
        fill: column.color,
        at: [column.x, 88],
        anchor: "baseline-left",
      },
      column.big,
    ),
    text(
      { font: sans, size: 18, fill: palette.text, at: [column.x, 122], anchor: "baseline-left" },
      column.label,
    ),
    ...(column.detail === ""
      ? []
      : [
          text(
            {
              font: sans,
              size: 15,
              fill: palette.muted,
              at: [column.x, 148],
              anchor: "baseline-left",
            },
            column.detail,
          ),
        ]),
  ]),
);

export default scene(
  {
    size: [1280, 720],
    title: "Dal, rice and tadka, station by station",
    desc: "Each recipe step is read in turn while a row of stations (bowl, saucepan, pot, small pan, board, plate) shows what is in each, with countdowns for what is waiting. Products of earlier steps move from their station into the next. The film ends on the plate with 38 minutes, 21 hands-on, 3 pieces of cookware and 3 techniques.",
    theme: palette,
    loop: false,
    duration,
    still: duration - 0.5,
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: palette.background }),
    shape({
      geometry: line([
        [48, 238],
        [1232, 238],
      ]),
      stroke: { paint: alpha(palette.muted, 0.4), width: 1 },
    }),
    reading,
    halfway,
    summary,
    row,
    rail,
  ],
);
