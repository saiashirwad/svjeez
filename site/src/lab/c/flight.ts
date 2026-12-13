import { required } from "../../required";
import planeText from "./plane.ts?raw";

export type Pt = readonly [number, number];

export interface Leg {
  readonly to: Pt;
  readonly over: number;
  readonly feel: number;
}

export interface Flight {
  readonly launch: number;
  readonly from: Pt;
  readonly legs: ReadonlyArray<Leg>;
}

export const WIDTH = 640;
export const HEIGHT = 300;

// The numbers the bench edits live in plane.ts, one per line, so this file reads
// its starting flight out of that source and writes edits back into it — the
// source the code pane shows is the scene's own file, with new numbers in it.
const numberIn = (pattern: RegExp, what: string): number => {
  const hit = pattern.exec(planeText);

  if (!hit) {
    throw new Error(`plane.ts has no ${what} to read.`);
  }

  return Number(hit[1]);
};

export const DURATION = numberIn(/const duration = (\d+(?:\.\d+)?);/, "duration");

const legPattern =
  /\{ to: \[(-?\d+),\s*(-?\d+)\], over: (\d+(?:\.\d+)?), feel: (-?\d+(?:\.\d+)?) \}/g;

export const INITIAL: Flight = {
  launch: numberIn(/const launch = (\d+(?:\.\d+)?);/, "launch"),
  from: [
    numberIn(/const from(?::[^=]+)?= \[(-?\d+),/, "from point"),
    numberIn(/const from(?::[^=]+)?= \[-?\d+,\s*(-?\d+)\]/, "from point"),
  ],
  legs: [...planeText.matchAll(legPattern)].map((m) => ({
    to: [Number(m[1]), Number(m[2])] as Pt,
    over: Number(m[3]),
    feel: Number(m[4]),
  })),
};

if (INITIAL.legs.length === 0) {
  throw new Error("plane.ts does not list any legs.");
}

/** The flight must land by then, so reactions and puffs finish inside the loop. */
export const LATEST_END = DURATION - 1.2;
export const MIN_OVER = 0.25;

const int = (v: number) => String(Math.round(v));
const dec = (v: number) => String(Number(v.toFixed(2)));

export const sourceOf = (flight: Flight): string => {
  let leg = 0;

  return planeText
    .replace(/const launch = \d+(?:\.\d+)?;/, () => `const launch = ${dec(flight.launch)};`)
    .replace(
      /const from(?::[^=]+)?= \[-?\d+,\s*-?\d+\];/,
      () => `const from: Pt = [${int(flight.from[0])}, ${int(flight.from[1])}];`,
    )
    .replaceAll(legPattern, () => {
      const l = flight.legs[leg++] ?? { to: [0, 0] as Pt, over: 0, feel: 0 };

      return `{ to: [${int(l.to[0])}, ${int(l.to[1])}], over: ${dec(l.over)}, feel: ${dec(l.feel)} }`;
    });
};

export const curve = (u: number, f: number) =>
  f < 0 ? u ** (1 - 3 * f) : 1 - (1 - u) ** (1 + 3 * f);

export const points = (flight: Flight): Array<Pt> => [
  flight.from,
  ...flight.legs.map((leg) => leg.to),
];

/** The Catmull-Rom segment through points i and i + 1, as the scene's spline draws it. */
const segment = (flight: Flight, i: number): readonly [Pt, Pt, Pt, Pt] => {
  const pts = points(flight);
  const at = (j: number): Pt => required(pts[Math.max(0, Math.min(pts.length - 1, j))]);

  return [at(i - 1), at(i), at(i + 1), at(i + 2)];
};

/** The segment's cubic control points: each end pulled a sixth of the span toward its far neighbour. */
const controls = (flight: Flight, i: number): readonly [Pt, Pt, Pt, Pt] => {
  const [p0, p1, p2, p3] = segment(flight, i);

  return [
    p1,
    [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
    [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6],
    p2,
  ];
};

const cubic = (c: readonly [Pt, Pt, Pt, Pt], u: number): Pt => {
  const [p1, c1, c2, p2] = c;
  const v = 1 - u;

  return [
    v * v * v * p1[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * p2[0],
    v * v * v * p1[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * p2[1],
  ];
};

export const segmentPoint = (flight: Flight, i: number, u: number): Pt =>
  cubic(controls(flight, i), u);

/** The derivative with respect to u along the segment, so its length is the speed at u. */
export const segmentTangent = (flight: Flight, i: number, u: number): Pt => {
  const [p1, c1, c2, p2] = controls(flight, i);
  const v = 1 - u;

  return [
    3 * v * v * (c1[0] - p1[0]) + 6 * v * u * (c2[0] - c1[0]) + 3 * u * u * (p2[0] - c2[0]),
    3 * v * v * (c1[1] - p1[1]) + 6 * v * u * (c2[1] - c1[1]) + 3 * u * u * (p2[1] - c2[1]),
  ];
};

const fixed1 = (v: number) => v.toFixed(1);

export const segmentPath = (flight: Flight, i: number): string => {
  const [p1, c1, c2, p2] = controls(flight, i);

  return `M${fixed1(p1[0])} ${fixed1(p1[1])}C${fixed1(c1[0])} ${fixed1(c1[1])} ${fixed1(c2[0])} ${fixed1(c2[1])} ${fixed1(p2[0])} ${fixed1(p2[1])}`;
};

/** The segment coordinate nearest a scene point: a coarse scan, then a golden-section refine. */
export const nearestU = (flight: Flight, leg: number, [x, y]: Pt): number => {
  const dist = (u: number) => {
    const p = segmentPoint(flight, leg, u);

    return Math.hypot(p[0] - x, p[1] - y);
  };

  let best = 0;
  let bestD = Infinity;

  for (let k = 0; k <= 40; k++) {
    const u = k / 40;
    const d = dist(u);

    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }

  let lo = Math.max(0, best - 1 / 40);
  let hi = Math.min(1, best + 1 / 40);
  const gr = (Math.sqrt(5) - 1) / 2;

  for (let k = 0; k < 32; k++) {
    const mid1 = hi - gr * (hi - lo);
    const mid2 = lo + gr * (hi - lo);

    if (dist(mid1) < dist(mid2)) {
      hi = mid2;
    } else {
      lo = mid1;
    }
  }

  return (lo + hi) / 2;
};

export const starts = (flight: Flight) => {
  let start = flight.launch;

  return flight.legs.map((leg) => {
    const s = start;
    start += leg.over;

    return s;
  });
};

export const end = (flight: Flight) =>
  flight.launch + flight.legs.reduce((sum, leg) => sum + leg.over, 0);

export const fly = (flight: Flight, t: number) => {
  let start = flight.launch;
  let i = 0;

  while (i < flight.legs.length - 1 && t > start + required(flight.legs[i]).over) {
    start += required(flight.legs[i++]).over;
  }
  const leg = required(flight.legs[i]);
  const s = Math.min(1, Math.max(0, (t - start) / leg.over));
  const u = curve(s, leg.feel);
  const [x, y] = segmentPoint(flight, i, u);
  const [dx, dy] = segmentTangent(flight, i, u);

  return { x, y, rotate: (Math.atan2(dy, dx) * 180) / Math.PI, leg: i, s, u };
};

export const when = (flight: Flight, x: number) => {
  for (let t = 0; t < DURATION - 2; t += 0.02) {
    if (fly(flight, t).x >= x) {
      return t;
    }
  }

  return undefined;
};
