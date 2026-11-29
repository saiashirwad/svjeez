import {
  alpha,
  circle,
  ease,
  enter,
  exit,
  group,
  line,
  path,
  pattern,
  rect,
  run,
  scene,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import { activeMinutes, recipe, totalMinutes } from "./recipe.ts";
import type { Step } from "./recipe.ts";
import { palette, sans, serif } from "./style.ts";
import { required } from "../required.ts";

const steps = recipe.steps;
const lanes = ["rice", "dal", "board", "tadka"];

// World space: x is minutes, rows are lanes. The camera is one group that scales and moves this.
const PX = 29;
const X0 = 110;
const Y0 = 70;
const PITCH = 88;
const BAR = 30;
const xOf = (minute: number) => X0 + minute * PX;
const yOf = (step: Step) => Y0 + lanes.indexOf(step.lane) * PITCH;
const finish = (step: Step) => step.start + step.active + step.wait;
const BOTTOM = Y0 + 3 * PITCH + BAR / 2;

// Viewport under the reading panel.
const PANEL = 215;
const VIEW = { width: 1200, height: 470, center: [640, 242] } as const;

/** A connector from where a step's product is ready to where the next step takes it up. */
const edge = (from: Step, to: Step) => {
  const sx = xOf(finish(from));
  const sy = yOf(from);
  const ex = xOf(to.start);
  const ey = yOf(to);
  if (from.lane === to.lane && ex - sx < 20) {
    // Butt joint on one lane: loop under the bars.
    const under = sy + BAR / 2;
    return {
      geometry: path()
        .moveTo([sx - 12, under])
        .curveTo([sx - 12, under + 26], [ex + 12, under + 26], [ex + 12, under]),
      end: [ex + 12, under] as const,
    };
  }
  if (from.lane === to.lane) {
    return { geometry: line([sx, sy], [ex, ey]), end: [ex, ey] as const };
  }
  const side = sy < ey ? -BAR / 2 : BAR / 2;
  const end = [ex + 12, ey + side] as const;
  return {
    geometry: path()
      .moveTo([sx - 2, sy])
      .curveTo(
        [sx + Math.max((ex - sx) * 0.6, 40), sy],
        [end[0], end[1] + Math.sign(side) * 40],
        end,
      ),
    end,
  };
};

// Which steps set the pace: follow products that are ready exactly when the next step starts.
const chainStart: Array<number> = [];
const tightFrom: Array<number | undefined> = [];
for (const step of steps) {
  const tight = step.uses
    .filter((j) => finish(required(steps[j])) === step.start)
    .sort((a, b) => required(chainStart[a]) - required(chainStart[b]))[0];
  tightFrom[step.index] = tight;
  chainStart[step.index] = tight === undefined ? step.start : required(chainStart[tight]);
}
const critical: Array<number> = [];
for (
  let at: number | undefined = steps.reduce((a, b) =>
    finish(b) - required(chainStart[b.index]) > finish(a) - required(chainStart[a.index]) ? b : a,
  ).index;
  at !== undefined;
  at = tightFrom[at]
) {
  critical.unshift(at);
}

// ── camera poses ────────────────────────────────────────────────────────────

const pose = (loMinute: number, hiMinute: number, loRow: number, hiRow: number) => {
  const top = Y0 + loRow * PITCH - BAR / 2 - 40;
  const bottom = Y0 + hiRow * PITCH + BAR / 2 + 45;
  const scale = Math.min(
    2.4,
    VIEW.width / ((hiMinute - loMinute) * PX + 60),
    VIEW.height / (bottom - top),
  );
  const cx = (xOf(loMinute) + xOf(hiMinute)) / 2;
  const cy = (top + bottom) / 2;
  return { scale, offset: [VIEW.center[0] - scale * cx, VIEW.center[1] - scale * cy] as const };
};

const closeUp = (step: Step) => {
  const sources = step.uses.map((j) => required(steps[j]));
  const rows = [step, ...sources].map((s) => lanes.indexOf(s.lane));
  const lo = Math.min(step.start, ...sources.map((s) => finish(s) - 4));
  return pose(lo, Math.max(finish(step), lo + 6), Math.min(...rows), Math.max(...rows));
};

const overview = { scale: 1, offset: [0, 20] as const };

// ── timeline ────────────────────────────────────────────────────────────────

const GLIDE = 0.8;
const begin: Array<number> = [];
let ovAt = 0;
{
  let t = 0;
  for (const step of steps) {
    begin[step.index] = t;
    const chars = step.tokens.reduce((n, token) => n + token.text.length, 0);
    t += 0.7 + Math.min(4.4, Math.max(3.2, 2 + chars * 0.02));
    if (step.index === 3) {
      ovAt = t;
      t += 3.8;
    }
  }
  begin[steps.length] = t;
}
const endAt = required(begin[steps.length]);
const critAt = endAt + 1.8;
const duration = critAt + 0.9 + 3.5;

const poses = [
  { at: 0, ...closeUp(required(steps[0])) },
  ...steps.slice(1).map((step) => ({ at: required(begin[step.index]), ...closeUp(step) })),
  { at: ovAt, ...overview },
  { at: endAt, ...overview },
]
  .sort((a, b) => a.at - b.at)
  .filter((p, i, all) => i === 0 || required(all[i - 1]).at !== p.at);

let cameraScale = track(required(poses[0]).scale);
let cameraOffset = track<readonly [number, number]>(required(poses[0]).offset);
for (const p of poses.slice(1)) {
  const d = p.at === ovAt || p.at === endAt ? 1 : GLIDE;
  cameraScale = cameraScale.to(p.scale, span(p.at, d), { curve: ease.inOut });
  cameraOffset = cameraOffset.to(p.offset, span(p.at, d), { curve: ease.inOut });
}

// ── map ─────────────────────────────────────────────────────────────────────

const hatch = pattern({
  size: [8, 8],
  rotate: 45,
  tile: shape({ geometry: line([0, 4], [8, 4]), stroke: { paint: palette.product, width: 1.5 } }),
});

const ticks = [0, 5, 10, 15, 20, 25, 30, 35, totalMinutes];

const axis = group([
  ticks.map((minute) => [
    shape({
      geometry: line([xOf(minute), 34], [xOf(minute), BOTTOM + 30]),
      stroke: { paint: palette.muted, width: 1, dash: [2, 5] },
      opacity: 0.5,
    }),
    text(
      {
        font: sans,
        size: 13,
        fill: palette.muted,
        at: [xOf(minute), 26],
        anchor: "baseline-center",
      },
      minute === 0 ? "0 min" : String(minute),
    ),
  ]),
  lanes.map((lane, i) =>
    text(
      {
        font: sans,
        size: 13,
        fill: palette.muted,
        at: [X0 - 12, Y0 + i * PITCH + 4],
        anchor: "baseline-right",
      },
      lane,
    ),
  ),
]);

const legend = group({ motion: enter(span(ovAt + 0.6, 0.4)) }, [
  shape({
    geometry: rect(26, 12, { radius: 3 }),
    offset: [X0, BOTTOM + 60],
    fill: palette.product,
  }),
  text(
    {
      font: sans,
      size: 13,
      fill: palette.muted,
      at: [X0 + 34, BOTTOM + 71],
      anchor: "baseline-left",
    },
    "hands-on",
  ),
  shape({
    geometry: rect(26, 12, { radius: 3 }),
    offset: [X0 + 120, BOTTOM + 60],
    fill: hatch,
    stroke: { paint: palette.product, width: 1.5 },
  }),
  text(
    {
      font: sans,
      size: 13,
      fill: palette.muted,
      at: [X0 + 154, BOTTOM + 71],
      anchor: "baseline-left",
    },
    "hands-free",
  ),
]);

const nodes = steps.map((step) => {
  const b = required(begin[step.index]);
  const width = (step.active + step.wait) * PX;
  const ringOff = begin[step.index + 1] ?? endAt + 0.2;
  return group(
    {
      offset: [xOf(step.start), yOf(step)],
      motion: enter(span(b + 0.7, 0.4), { from: { opacity: 0, offset: [-12, 0] } }),
    },
    [
      shape({
        geometry: rect(step.active * PX, BAR, { radius: step.wait > 0 ? [6, 0, 0, 6] : 6 }),
        offset: [0, -BAR / 2],
        fill: palette.product,
      }),
      step.wait > 0 && [
        shape({
          geometry: rect(step.wait * PX, BAR, { radius: [0, 6, 6, 0] }),
          offset: [step.active * PX, -BAR / 2],
          fill: hatch,
          stroke: { paint: palette.product, width: 1.5 },
        }),
        text(
          {
            font: sans,
            size: 12,
            fill: palette.muted,
            at: [step.active * PX + 6, BAR / 2 + 16],
            anchor: "baseline-left",
          },
          `${step.wait} min hands-free`,
        ),
      ],
      text(
        {
          font: sans,
          weight: 600,
          size: 14,
          fill: palette.text,
          at: [width, -BAR / 2 - 8],
          anchor: "baseline-right",
        },
        step.makes,
      ),
      shape({
        geometry: rect(width + 8, BAR + 8, { radius: 9 }),
        offset: [-4, -BAR / 2 - 4],
        stroke: { paint: palette.text, width: 2.5, fixedWidth: true },
        opacity: track(0)
          .to(1, span(b + 0.7, 0.3))
          .to(0, span(ringOff, 0.3)),
      }),
    ],
  );
});

/** Dashed outlines of what is still to come, shown while the camera is zoomed out mid-way. */
const ghosts = steps.slice(4).map((step) =>
  shape({
    geometry: rect((step.active + step.wait) * PX, BAR, { radius: 6 }),
    offset: [xOf(step.start), yOf(step) - BAR / 2],
    stroke: { paint: palette.muted, width: 1.5, dash: [5, 4] },
    opacity: track(0)
      .to(0.9, span(ovAt + 0.6, 0.5))
      .to(0, span(required(begin[step.index]) + 0.4, 0.3)),
  }),
);

const links = steps.flatMap((step) =>
  step.uses.map((j, k) => {
    const link = edge(required(steps[j]), step);
    const from = required(begin[step.index]) + 0.9 + k * 0.15;
    const source = required(steps[j]);
    return [
      shape({
        geometry: rect((source.active + source.wait) * PX + 8, BAR + 8, { radius: 9 }),
        offset: [xOf(source.start) - 4, yOf(source) - BAR / 2 - 4],
        stroke: { paint: palette.text, width: 2, dash: [5, 4], fixedWidth: true },
        opacity: track(0)
          .to(1, span(from - 0.1, 0.25))
          .to(0, span(from + 1.6, 0.4)),
      }),
      shape({
        geometry: link.geometry,
        stroke: { paint: palette.text, width: 2, cap: "round" },
        draw: track(0).to(1, span(from, 0.7)),
      }),
      shape({
        geometry: circle(4.5),
        offset: link.end,
        fill: palette.text,
        opacity: track(0).to(1, span(from + 0.6, 0.15)),
      }),
    ];
  }),
);

const criticalPath = [
  text(
    {
      font: sans,
      weight: 600,
      size: 14,
      fill: palette.time,
      at: [X0, yOf(required(steps[required(critical[0])])) - BAR / 2 - 8],
      anchor: "baseline",
      opacity: track(0).to(1, span(critAt, 0.4)),
    },
    "critical path",
  ),
  critical.map((i) => {
    const step = required(steps[i]);
    return shape({
      geometry: rect((step.active + step.wait) * PX + 8, BAR + 8, { radius: 9 }),
      offset: [xOf(step.start) - 4, yOf(step) - BAR / 2 - 4],
      stroke: { paint: palette.time, width: 3.5 },
      draw: track(0).to(1, span(critAt, 0.9)),
    });
  }),
  critical.slice(1).map((i) =>
    shape({
      geometry: edge(required(steps[required(tightFrom[i])]), required(steps[i])).geometry,
      stroke: { paint: palette.time, width: 4, cap: "round" },
      draw: track(0).to(1, span(critAt, 0.9)),
    }),
  ),
];

const camera = group({ origin: { own: [0, 0] }, scale: cameraScale, offset: cameraOffset }, [
  axis,
  legend,
  ghosts,
  nodes,
  links,
  criticalPath,
]);

// ── reading panel ───────────────────────────────────────────────────────────

const chip = (label: string, color: typeof palette.text, fill: typeof palette.text) =>
  stack(
    { padding: [6, 12], fill, radius: 8 },
    text({ font: sans, weight: 600, size: 15, fill: color }, label),
  );

const sentences = steps.map((step) => {
  const b = required(begin[step.index]);
  const words = step.tokens.map((token) => {
    switch (token.kind) {
      case "text":
        return token.text;
      case "verb":
        return run({ weight: 600, fill: palette.verb }, token.text);
      case "technique":
        return run({ weight: 600, fill: palette.technique }, token.text);
      case "cue":
        return run({ italic: true, fill: palette.cue }, token.text);
      case "ingredient":
        return [
          token.amount &&
            run({ font: sans, fill: palette.ingredient, opacity: 0.75 }, `${token.amount} `),
          run({ weight: 600, fill: palette.ingredient }, token.text),
        ];
      case "product":
        return run({ weight: 600, fill: palette.product }, token.text);
      case "cookware":
        return run({ weight: 600, fill: palette.cookware }, token.text);
      default:
        return run({ weight: 600, fill: palette.time }, token.text);
    }
  });
  const chips = step.tokens.flatMap((token) => {
    switch (token.kind) {
      case "product":
        return [
          chip(`${token.text} from step ${token.from + 1}`, palette.product, palette.productFill),
        ];
      case "time":
        return [chip(token.text, palette.time, palette.timeFill)];
      case "technique":
        return [chip(`${token.text}: ${token.gloss}`, palette.technique, palette.surface)];
      default:
        return [];
    }
  });
  return group(
    {
      motion: [
        enter(span(b + 0.3, 0.4), { from: { opacity: 0, offset: [0, 8] } }),
        exit(span(step.index === 3 ? ovAt : (begin[step.index + 1] ?? endAt), 0.25)),
      ],
    },
    [
      text({ font: sans, size: 15, fill: palette.muted, at: [48, 30], anchor: "baseline-left" }, [
        run({ weight: 600 }, `Step ${step.index + 1} of ${steps.length}`),
        `  ·  minute ${step.start}`,
      ]),
      text(
        { font: serif, size: 30, lineHeight: 1.3, width: 1184, fill: palette.text, at: [48, 50] },
        words,
      ),
      stack({ direction: "row", gap: 10, at: [48, 150] }, chips),
    ],
  );
});

const midway = group(
  {
    motion: [
      enter(span(ovAt + 0.6, 0.4), { from: { opacity: 0, offset: [0, 8] } }),
      exit(span(ovAt + 3.4, 0.25)),
    ],
  },
  [
    text(
      { font: serif, size: 40, fill: palette.text, at: [48, 52] },
      `${4} of ${steps.length} steps placed`,
    ),
    text(
      { font: sans, size: 20, fill: palette.muted, at: [48, 112] },
      "The next ones fit into the waiting time.",
    ),
  ],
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

const summary = group(
  { motion: enter(span(endAt + 0.6, 0.5), { from: { opacity: 0, offset: [0, 8] } }) },
  [
    [
      {
        x: 48,
        big: `${totalMinutes} min`,
        label: "start to plate",
        detail: "",
        color: palette.text,
      },
      {
        x: 360,
        big: `${activeMinutes} min`,
        label: "hands-on",
        detail: `${totalMinutes - activeMinutes} min is waiting`,
        color: palette.product,
      },
      {
        x: 700,
        big: String(cookware.length),
        label: "pots and pans",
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
    ].map((column) => [
      text(
        {
          font: serif,
          weight: 600,
          size: 60,
          fill: column.color,
          at: [column.x, 70],
          anchor: "baseline-left",
        },
        column.big,
      ),
      text(
        { font: sans, size: 18, fill: palette.text, at: [column.x, 106], anchor: "baseline-left" },
        column.label,
      ),
      column.detail &&
        text(
          {
            font: sans,
            size: 15,
            fill: palette.muted,
            at: [column.x, 134],
            anchor: "baseline-left",
          },
          column.detail,
        ),
    ]),
  ],
);

export default scene(
  {
    size: [1280, 720],
    duration,
    loop: false,
    still: duration - 0.5,
    theme: palette,
    title: "Dal, rice and tadka as a dependency map",
    desc: "Eight recipe steps placed on a minutes axis, one lane per pot. Each step's sentence is read in turn while connectors show which earlier products it uses. The map ends zoomed out with the 38-minute total, the critical path, cookware and techniques.",
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: palette.background }),
      group({ offset: [0, PANEL], clip: rect(1280, 720 - PANEL) }, camera),
      shape({
        geometry: line([48, 206], [1232, 206]),
        stroke: { paint: alpha(palette.muted, 0.4), width: 1 },
      }),
      sentences,
      midway,
      summary,
    ]),
);
