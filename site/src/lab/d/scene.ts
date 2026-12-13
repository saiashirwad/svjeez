import { required } from "../../required";
import { tex } from "@svjeez/math";
import {
  blur,
  circle,
  ease,
  enter,
  group,
  line,
  morph,
  polygon,
  rect,
  sampled,
  scene,
  shape,
  span,
  track,
} from "svjeez";
import type { Hex, Scene, SceneElement, Vec } from "svjeez";

import type { Outline, Point } from "./outline";

export interface Frame {
  readonly outline: Outline;
  readonly n: number;
  readonly before: { readonly outline: Outline; readonly n: number };
  readonly freshFrom: number;
  /** Seconds the pen takes to go once around. */
  readonly loop: number;
}

const SHOWN = 10;

const W = 960;
const H = 540;

/** Scene pixels per unit, where one unit is half the drawing's longer side. */
const UNIT = 168;
const CX = 300;
const CY = 270;
const STEPS = 720;

const SAMPLES = 512;

const SX = 770;
const SY = 500;

interface FourierTerm {
  readonly k: number;
  readonly r: number;
  readonly phase: number;
}

interface Spectrum {
  readonly mean: Point;
  readonly points: ReadonlyArray<Point>;
  readonly terms: ReadonlyArray<FourierTerm>;
}

const lerp = (a: Point, b: Point, u: number): Point => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
];

/** `count` points evenly spaced by arc length around a closed polyline. */
const resample = (points: ReadonlyArray<Point>, count: number): Array<Point> => {
  const closed = [...points, required(points[0])];
  const cumulative = [0];

  for (let i = 1; i < closed.length; i++) {
    cumulative.push(
      required(cumulative[i - 1]) +
        Math.hypot(
          required(closed[i])[0] - required(closed[i - 1])[0],
          required(closed[i])[1] - required(closed[i - 1])[1],
        ),
    );
  }
  const total = required(cumulative.at(-1));
  let j = 1;

  return Array.from({ length: count }, (_, i) => {
    const at = (total * i) / count;

    while (j < closed.length - 1 && required(cumulative[j]) < at) {
      j++;
    }
    const spanLength = required(cumulative[j]) - required(cumulative[j - 1]);

    return lerp(
      required(closed[j - 1]),
      required(closed[j]),
      spanLength > 0 ? (at - required(cumulative[j - 1])) / spanLength : 0,
    );
  });
};

/** The discrete Fourier transform of the outline, every term but the mean, largest first. */
const fourierOf = (outline: Outline, samples: number): Spectrum => {
  const points = resample(outline, samples);
  const n = points.length;
  const table = Array.from({ length: n }, (_, m): Point => [
    Math.cos((2 * Math.PI * m) / n),
    Math.sin((2 * Math.PI * m) / n),
  ]);

  const terms: Array<FourierTerm> = [];
  let mean: Point = [0, 0];

  for (let k = -n / 2 + 1; k <= n / 2; k++) {
    let re = 0;
    let im = 0;

    points.forEach(([x, y], i) => {
      const [c, s] = required(table[(((-k * i) % n) + n) % n]);
      re += x * c - y * s;
      im += x * s + y * c;
    });
    re /= n;
    im /= n;

    if (k === 0) {
      mean = [re, im];
    } else {
      terms.push({ k, r: Math.hypot(re, im), phase: Math.atan2(im, re) });
    }
  }

  terms.sort((a, b) => b.r - a.r || Math.abs(a.k) - Math.abs(b.k));

  return { mean, points, terms };
};

const hue = (k: number) => {
  const turns = Math.min(1, Math.log2(Math.abs(k)) / 6);

  return k > 0 ? 18 + 150 * turns : 190 + 140 * turns;
};

const hex = (h: number, l = 0.66): Hex => {
  const s = 0.86;

  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));

    return Math.round(255 * c)
      .toString(16)
      .padStart(2, "0");
  };

  return `#${f(0)}${f(8)}${f(4)}`;
};

const color = (k: number) => hex(hue(k));

const fix = (v: number, digits: number) => Number(v.toFixed(digits));

const term = ({ k, r, phase }: FourierTerm) => {
  const kt = k === 1 ? "t" : k === -1 ? "-t" : `${k}t`;
  const p = Math.abs(phase) < 0.005 ? "" : `${phase < 0 ? "-" : "+"}${Math.abs(phase).toFixed(2)}`;
  const size = r >= 0.01 ? r.toFixed(2) : String(Number(r.toPrecision(1)));

  return `\\color{${color(k)}}{${size}\\,e^{i(${kt}${p})}}`;
};

const formula = (terms: ReadonlyArray<FourierTerm>, count: number) => {
  const shown = terms.slice(0, Math.min(count, SHOWN));
  const rows: Array<string> = [];

  for (let i = 0; i < shown.length; i += 2) {
    rows.push(
      `${i ? "&+" : "&="}${shown
        .slice(i, i + 2)
        .map(term)
        .join("+")}`,
    );
  }

  if (count > shown.length) {
    rows.push(String.raw`&+\cdots`);
  }

  return `\\begin{aligned}z(t)&=\\sum_{n=1}^{${count}}c_n\\,e^{ik_nt}\\\\${rows.join(String.raw`\\`)}\\end{aligned}`;
};

export const build = ({ outline, n, before, freshFrom, loop: D }: Frame): Scene => {
  const series = fourierOf(outline, SAMPLES);
  const terms = series.terms.slice(0, n);

  const beforeTerms =
    before.outline === outline ? series.terms : fourierOf(before.outline, SAMPLES).terms;

  /** The pen at s of one loop, in scene pixels. */
  const pen = (s: number): Vec => {
    let x = 0;
    let y = 0;

    for (const { k, r, phase } of terms) {
      x += r * Math.cos(2 * Math.PI * k * s + phase);
      y += r * Math.sin(2 * Math.PI * k * s + phase);
    }

    return [CX + UNIT * x, CY - UNIT * y];
  };

  const trace = Array.from({ length: STEPS + 1 }, (_, j) => pen(j / STEPS));
  const along = [0];

  for (let j = 1; j <= STEPS; j++) {
    along.push(
      required(along[j - 1]) +
        Math.hypot(
          required(trace[j])[0] - required(trace[j - 1])[0],
          required(trace[j])[1] - required(trace[j - 1])[1],
        ),
    );
  }

  const length = required(along[STEPS]) || 1;
  const traceGeometry = polygon(trace.slice(0, STEPS).map(([x, y]): Vec => [fix(x, 1), fix(y, 1)]));

  const inked = sampled(
    (t) => {
      const u = Math.min(STEPS - 1e-6, (t / D) * STEPS);
      const j = Math.floor(u);

      return (
        (required(along[j]) + (required(along[j + 1]) - required(along[j])) * (u - j)) / length
      );
    },
    span(0, D),
    { step: D / 240, tolerance: 0.001 },
  );

  const chain = terms.reduceRight<SceneElement | undefined>((inner, { k, r, phase }, i) => {
    const ride = i ? required(terms[i - 1]) : undefined;

    const from: Vec = ride
      ? [
          fix(ride.r * Math.cos(ride.phase) * UNIT, 2),
          fix(-ride.r * Math.sin(ride.phase) * UNIT, 2),
        ]
      : [CX, CY];

    const arm: Vec = [fix(r * Math.cos(phase) * UNIT, 2), fix(-r * Math.sin(phase) * UNIT, 2)];
    const turns = k - (ride ? ride.k : 0);
    const big = r * UNIT > 1.2;
    const fresh = i >= freshFrom;
    const tint = color(k);

    return group(
      {
        at: from,
        origin: "at",
        rotate: track(0).to(-360 * turns, span(0, D), { curve: ease.linear }),
      },
      [
        big &&
          shape({
            geometry: circle(fix(r * UNIT, 2)),
            fill: "none",
            stroke: { paint: tint, width: 1 },
            opacity: 0.32,
            ...(fresh && {
              motion: enter(span(0, 0.7), { from: { scale: 0, opacity: 1 }, curve: ease.pop }),
            }),
          }),
        big &&
          shape({
            geometry: line([0, 0], arm),
            stroke: { paint: tint, width: i < 3 ? 2 : 1.25, cap: "round" },
            opacity: 0.9,
          }),
        inner ??
          group({ at: arm }, [
            shape({ geometry: circle(9), fill: "#fff3c4", opacity: 0.18 }),
            shape({ geometry: circle(3.5), fill: "#fff8e0" }),
          ]),
      ],
    );
  }, undefined);

  const at = { size: 21, at: [600, 42] as Vec, fill: "#d9d6cf" } as const;
  const swap = morph(
    tex({ ...at, source: formula(beforeTerms, before.n) }),
    tex({ ...at, source: formula(terms, terms.length) }),
    span(0.05, 0.55),
  );

  const biggest = required(terms[0]).r;

  const bars = terms.map(({ k, r }, i) => {
    const x = SX + Math.sign(k) * Math.sqrt(Math.min(Math.abs(k), 200)) * 11;
    const h = Math.max(2, 92 * Math.sqrt(r / biggest));

    return shape({
      key: i,
      geometry: rect(3, h, { radius: 1.5 }),
      at: [x - 1.5, SY - h],
      fill: color(k),
      ...(i >= freshFrom && {
        motion: enter(span(0, 0.6), {
          from: { scale: 0, offset: [0, 12], opacity: 1 },
          curve: ease.pop,
        }),
      }),
    });
  });

  const zero = tex({
    source: "0",
    size: 13,
    at: [SX, SY + 8],
    fill: "#8a8790",
    anchor: [0.5, 0],
  });
  const kLabel = tex({
    source: "k",
    size: 15,
    at: [934, SY + 6],
    fill: "#8a8790",
    anchor: [1, 0],
  });

  const {
    mean: [mx, my],
    points,
  } = series;
  const step = Math.max(1, Math.floor(points.length / 256));
  const drawn = points
    .filter((_, i) => i % step === 0)
    .map(([x, y]): Vec => [fix(x - mx, 3), fix(my - y, 3)]);

  return scene(
    {
      size: [W, H],
      duration: D,
      title: "Fourier",
      desc: `${terms.length} circles, each spinning on the tip of the last, trace a drawing, beside the sum that draws it.`,
      still: D * 0.999,
    },
    (canvas) => [
      shape({ geometry: canvas.rect, fill: "#111015" }),
      shape({
        geometry: polygon(drawn),
        at: [CX, CY],
        fill: "none",
        stroke: { paint: "#ffffff", width: 1.5, dash: [3, 4] },
        opacity: 0.14,
      }),
      shape({
        geometry: traceGeometry,
        fill: "none",
        stroke: { paint: "#ffd36b", width: 1.5, join: "round" },
        opacity: 0.22,
      }),
      shape({
        geometry: traceGeometry,
        fill: "none",
        stroke: { paint: "#ffd36b", width: 2.5, join: "round", cap: "round" },
        effects: [blur(4)],
        draw: inked,
        opacity: 0.85,
      }),
      shape({
        geometry: traceGeometry,
        fill: "none",
        stroke: { paint: "#ffd36b", width: 2.5, join: "round", cap: "round" },
        draw: inked,
      }),
      chain,
      swap,
      shape({
        geometry: line([606, SY + 0.5], [934, SY + 0.5]),
        stroke: { paint: "#ffffff", width: 1 },
        opacity: 0.18,
      }),
      bars,
      zero,
      kLabel,
    ],
  );
};
