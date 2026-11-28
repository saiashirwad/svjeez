import { SceneError } from "../model/scene-error";
import { EPSILON } from "../model/time";
import type { Seconds } from "../model/time";
import type { Animated, Geometry, Key, Lane, Layer, ShapeNode, Vec } from "../model/ir";
import { atRest, isLane } from "../model/lane";
import { sourceFrom, traced } from "./identity";
import { caller } from "../svg/traced";
import { withCommon } from "./nodes";
import type { Common, SceneElement, StrokeProps } from "./nodes";
import type { Anchor } from "./refs";
import {
  blendVec,
  breaksOf,
  commonPeriod,
  follow,
  laneFrom as keyed,
  wrapped,
  valueAt,
} from "../model/sample";
import type { Idle } from "../model/sample";
import { ease } from "./spring";
import type { RunKey } from "./spring";

import type { Connect } from "./settle";
import type { Anim } from "./track";
import { lookOf, paintedBoxOf } from "../model/painted";
import { isNumber } from "../model/guards";
import { add } from "../model/vec";

export interface ArrowProps extends Omit<
  Common,
  "at" | "anchor" | "origin" | "rotate" | "scale" | "skew"
> {
  readonly from: Vec | Anchor;
  readonly to: Vec | Anchor;
  readonly stroke: StrokeProps;
  readonly bend?: number;
  readonly inset?: number;
  /** How much of the arrow is drawn, from 0 to 1: the shaft is trimmed to [0, draw] and the head rides its tip. */
  readonly draw?: Anim<number>;
  readonly head?: number | "none";
}

const SPREAD = 0.45;

const DEG = 180 / Math.PI;

const turn = ([x, y]: Vec, degrees: number): Vec => {
  const a = degrees / DEG;

  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};

const bow = (bend: number): readonly [Vec, Vec, Vec, Vec] => {
  const control: Vec = [0.5, bend];

  return [
    [0, 0],
    [control[0] * (2 / 3), control[1] * (2 / 3)],
    [1 + (control[0] - 1) * (2 / 3), control[1] * (2 / 3)],
    [1, 0],
  ];
};

const cubicAt = (p: readonly [Vec, Vec, Vec, Vec], u: number): Vec => {
  const s = 1 - u;
  const [a, b, c, d] = [s * s * s, 3 * s * s * u, 3 * s * u * u, u * u * u];

  return [
    a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0],
    a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1],
  ];
};

const SEGMENTS = 64;

/** Sampling tables are dense; an absent entry means their construction and reader disagree. */
const sampleAt = <T>(values: ReadonlyArray<T>, index: number): T => {
  const value = values[index];
  if (value === undefined) {
    throw new SceneError(`Arrow sampling has no value at index ${index}.`);
  }
  return value;
};

const sampledVec = (values: ReadonlyArray<number>): Vec => [
  sampleAt(values, 0),
  sampleAt(values, 1),
];
const sampledNumber = (values: ReadonlyArray<number>): number => sampleAt(values, 0);

interface Reading {
  readonly at: Vec;
  readonly heading: number;
}

interface Along {
  (fraction: number): Reading;
  /** The shaft's arc length when its chord is 1. */
  readonly total: number;
}

const along = (bend: number): Along => {
  if (bend === 0) {
    return Object.assign((fraction: number): Reading => ({ at: [fraction, 0], heading: 0 }), {
      total: 1,
    });
  }
  const curve = bow(bend);
  const points = Array.from({ length: SEGMENTS + 1 }, (_, i) => cubicAt(curve, i / SEGMENTS));
  const lengths = [0];

  let total = 0;
  for (let i = 1; i <= SEGMENTS; i++) {
    const a = sampleAt(points, i - 1);
    const b = sampleAt(points, i);
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    lengths.push(total);
  }

  const read = (fraction: number): Reading => {
    const goal = Math.min(1, Math.max(0, fraction)) * total;

    const i = Math.max(
      1,
      lengths.findIndex((length) => length >= goal - EPSILON),
    );

    const [a, b] = [sampleAt(points, i - 1), sampleAt(points, i)];
    const before = sampleAt(lengths, i - 1);
    const share = (goal - before) / Math.max(EPSILON, sampleAt(lengths, i) - before);

    return {
      at: [a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share],
      heading: Math.atan2(b[1] - a[1], b[0] - a[0]) * DEG,
    };
  };

  return Object.assign(read, { total });
};

const shaftOf = (bend: number, length: number, start: Vec, angle: number): Geometry => {
  const place = ([x, y]: Vec): Vec => add(start, turn([x * length, y * length], angle));

  if (bend === 0) {
    return { kind: "line", from: place([0, 0]), to: place([1, 0]) };
  }
  const [p0, c1, c2, p3] = bow(bend);

  return {
    kind: "path",
    contours: [{ start: place(p0), curves: [[place(c1), place(c2), place(p3)]], closed: false }],
    rule: "nonzero",
  };
};

const headOf = (size: number, tip: Vec, angle: number): Geometry => {
  const barb = (side: number): Vec =>
    add(tip, turn([-size * Math.cos(SPREAD), side * size * Math.sin(SPREAD)], angle));

  return { kind: "points", points: [barb(-1), tip, barb(1)], closed: false };
};

const GRID = 1 / 60;

const FLIP = 0.001;

/** 0/1 lane: 1 while the predicate holds, sampled on a grid and at every break, each flip bisected to a millisecond. */
const laneOf = (
  holds: (t: Seconds) => boolean,
  breaks: ReadonlyArray<Seconds>,
  duration: Seconds,
): Animated<number> => {
  const grid = Array.from({ length: Math.floor(duration / GRID) + 1 }, (_, i) => i * GRID);

  const times = [...new Set([0, duration, ...breaks, ...grid])]
    .filter((t) => t >= 0 && t <= duration)
    .sort((x, y) => x - y);

  const keys: [Key<number>, ...Array<Key<number>>] = [{ t: 0, value: holds(0) ? 1 : 0 }];
  let state = holds(0);
  let before = 0;

  for (const t of times) {
    if (holds(t) !== state) {
      let [lo, hi] = [before, t];

      while (hi - lo > FLIP) {
        const mid = (lo + hi) / 2;

        if (holds(mid) === state) {
          lo = mid;
        } else {
          hi = mid;
        }
      }

      state = !state;
      keys.push({ t: hi, value: state ? 1 : 0, ease: ease.hold });
    }

    before = t;
  }

  const [first, second, ...rest] = keys;

  if (!second) {
    return first.value;
  }
  const lane: Lane<number> = { kind: "lane", keys: [first, second, ...rest] };

  return lane;
};

const seenBy = (shown: Animated<number>, duration: Seconds): ((t: Seconds) => Seconds) => {
  if (!isLane(shown)) {
    return (t) => t;
  }
  const keys = wrapped(shown, duration);

  const windows = keys.flatMap((key, i): Array<readonly [Seconds, Seconds]> =>
    key.value > 0.5 ? [[i === 0 ? 0 : key.t, keys[i + 1]?.t ?? duration]] : [],
  );

  const last = windows.at(-1);
  if (!last) {
    return (t) => t;
  }

  return (t) => {
    if (windows.some(([start, end]) => t >= start - EPSILON && t <= end + EPSILON)) {
      return t;
    }
    const next = windows.find(([start]) => start > t);

    return next ? next[0] : last[1];
  };
};

const steadyWhileHidden = (
  value: Animated<Vec>,
  seen: (t: Seconds) => Seconds,
  breaks: ReadonlyArray<Seconds>,
  idle: ReadonlyArray<Idle>,
): Animated<Vec> => {
  if (!isLane(value)) {
    return value;
  }

  const held = keyed(
    follow((t) => valueAt(value, seen(t), blendVec), breaks, NEAR, [], [value], true, idle),
    sampledVec,
  );

  return isLane(held) ? value : held;
};

const layer = (rotate: Animated<number>, opacity: Animated<number>): Array<Layer> =>
  !isLane(rotate) && !isLane(opacity) && rotate === 0 && opacity === 1
    ? []
    : [{ offset: [0, 0], rotate, scale: [1, 1], skew: 0, opacity }];

const NEAR = 0.05;

const ANGLE = 0.02;

interface Pose {
  readonly start: Vec;
  readonly angle: number;
  readonly length: number;
}

const drawn = (
  node: ShapeNode,
  geometry: Animated<Geometry>,
  at: Animated<Vec>,
  layers: Array<Layer>,
  rest: Animated<Vec> | undefined,
): ShapeNode => {
  const { trim: _, ...plain } = node;

  return {
    ...plain,
    geometry,
    at,
    box: paintedBoxOf(atRest(geometry), lookOf({ stroke: node.stroke, trim: rest })),
    origin: [0, 0],
    layers,
    ...(rest !== undefined && { trim: rest }),
  };
};

const connect =
  (bend: number, size: number, inset: number): Connect =>
  ([from, to], children, scene, unseen) => {
    const [shaft, head] = children;
    if (shaft?.kind !== "shape" || (head !== undefined && head.kind !== "shape") || !from || !to) {
      throw new SceneError(
        "Arrow connection needs two endpoints, a shaft shape and an optional head shape.",
      );
    }
    const trim = shaft.trim ?? ([0, 1] as const);
    const path = along(bend);

    const pose = (t: Seconds): Pose => {
      const [a, b] = [valueAt(from, t, blendVec), valueAt(to, t, blendVec)];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const distance = Math.hypot(dx, dy);
      const [ux, uy] = distance > EPSILON ? [dx / distance, dy / distance] : [1, 0];

      return {
        start: [a[0] + ux * inset, a[1] + uy * inset],
        angle: Math.atan2(uy, ux) * DEG,
        length: Math.max(0, distance - inset * 2),
      };
    };

    const tipOf = (t: Seconds): readonly [Vec, number] => {
      const { start, angle, length } = pose(t);
      const end = path(valueAt(trim, t, blendVec)[1]);

      return [
        add(start, turn([end.at[0] * length, end.at[1] * length], angle)),
        angle + end.heading,
      ];
    };

    const depth = size * Math.cos(SPREAD);

    const shownAt = (t: Seconds): boolean => {
      const length = pose(t).length * path.total;
      const [a, b] = valueAt(trim, t, blendVec);

      return length > EPSILON && (b - a) * length >= Math.min(depth, length) - EPSILON;
    };

    const moving = isLane(from) || isLane(to);

    if (!moving && !isLane(trim)) {
      const { start, angle, length } = pose(0);
      const [tip, heading] = tipOf(0);
      const shows = shownAt(0) ? 1 : 0;

      return [
        drawn(shaft, shaftOf(bend, length, start, angle), [0, 0], [], shaft.trim),
        ...(head
          ? [drawn(head, headOf(size, tip, heading), [0, 0], layer(0, shows), undefined)]
          : []),
      ];
    }

    const ends = [from, to, trim];
    // Ends that all loop draw an arrow that loops with them: one period of it says it all.
    const period = commonPeriod(ends);
    const duration = period ?? scene;
    const idle = period === undefined ? unseen : [];

    const looped = <T>(value: Animated<T>): Animated<T> =>
      period !== undefined && isLane(value) ? { ...value, period } : value;

    const laneFrom = <T>(keys: ReadonlyArray<RunKey>, join: (values: ReadonlyArray<number>) => T) =>
      looped(keyed(keys, join));

    const breaks = breaksOf(ends, duration);
    const shown = looped(laneOf(shownAt, breaks, duration));
    const seen = seenBy(shown, duration);
    const posed = (t: Seconds): Pose => pose(seen(t));

    const at = looped(steadyWhileHidden(from, seen, breaks, idle));

    const stretch = follow((t) => [posed(t).length], breaks, NEAR, [], ends, false, idle);
    const longest = Math.max(EPSILON, ...stretch.map((key) => sampledNumber(key.values)));
    const fixed = laneFrom(stretch, sampledNumber);

    const turning = Math.max(ANGLE, (NEAR / (inset + longest + size)) * DEG);

    const angle = laneFrom(
      follow((t) => [posed(t).angle], breaks, turning, [0], ends, false, idle),
      sampledNumber,
    );

    const start: Vec = [inset, 0];

    const [geometry, rest] = !isLane(fixed)
      ? [shaftOf(bend, fixed, start, 0), shaft.trim]
      : bend === 0
        ? [
            shaftOf(0, longest, start, 0),
            laneFrom(
              follow(
                (t) => {
                  const share = Math.min(1, posed(t).length / longest);
                  const [a, b] = valueAt(trim, t, blendVec);

                  return [a * share, b * share];
                },
                breaks,
                NEAR / longest,
                [],
                ends,
                false,
                idle,
              ),
              sampledVec,
            ),
          ]
        : [
            laneFrom(stretch, (values) => shaftOf(bend, sampledNumber(values), start, 0)),
            shaft.trim,
          ];

    if (!head) {
      return [drawn(shaft, geometry, at, layer(angle, 1), rest)];
    }

    const end = (t: Seconds): readonly [Vec, number] => {
      const { length } = posed(t);
      const reached = path(valueAt(trim, t, blendVec)[1]);

      return [[inset + reached.at[0] * length, reached.at[1] * length], reached.heading];
    };

    const ride: Layer = {
      offset: laneFrom(
        follow((t) => end(t)[0], breaks, NEAR, [], ends, true, idle),
        sampledVec,
      ),
      rotate: laneFrom(
        follow((t) => [end(t)[1]], breaks, turning, [0], ends, false, idle),
        sampledNumber,
      ),
      scale: [1, 1],
      skew: 0,
      opacity: 1,
    };

    return [
      drawn(shaft, geometry, at, layer(angle, 1), rest),
      drawn(
        head,
        headOf(size, [0, 0], 0),
        at,
        [{ offset: [0, 0], rotate: angle, scale: [1, 1], skew: 0, opacity: shown }, ride],
        undefined,
      ),
    ];
  };

export const arrow = (props: ArrowProps): SceneElement => {
  const label = "arrow()";
  const at = caller();
  const refuse = (problem: string): SceneError =>
    new SceneError(problem, undefined, { node: label, ...(at && { source: sourceFrom(at) }) });
  const { from, to, stroke, bend = 0, inset = 0, draw, head = 8, ...common } = props;

  if ("at" in common || "anchor" in common) {
    throw refuse(
      `${label} is placed by its from and to, so it takes no ${"at" in common ? "at" : "anchor"}.`,
    );
  }

  if (head !== "none" && !(head > 0 && Number.isFinite(head))) {
    throw refuse(
      `${label} needs a head longer than 0, got ${String(head)}. For a plain line, write head: "none".`,
    );
  }

  if (stroke === undefined || stroke.paint === undefined) {
    throw refuse(`${label} needs a stroke with a paint, as in stroke: { paint: theme.text }.`);
  }
  const { width = 1.5, cap = "round", join = "round", ...rest } = stroke;

  if (isNumber(width) && !(width >= 0 && Number.isFinite(width))) {
    throw refuse(`${label} needs a stroke width of 0 or more, got ${width}.`);
  }

  if (!(inset >= 0 && Number.isFinite(inset))) {
    throw refuse(`${label} needs an inset of 0 or more, got ${inset}.`);
  }

  if (!Number.isFinite(bend)) {
    throw refuse(`${label} needs a finite bend, got ${bend}.`);
  }
  const drawn: StrokeProps = { ...rest, width, cap, join };
  const size = head === "none" ? 0 : head;

  return traced(
    {
      type: "group",
      props: {
        ...withCommon(common),
      },
      children: [
        {
          type: "shape",
          props: {
            key: "shaft",
            geometry: { kind: "line", from: [0, 0], to: [1, 0] },
            stroke: drawn,
            ...(draw !== undefined && { draw }),
          },
        },
        ...(size > 0
          ? [
              {
                type: "shape",
                props: { key: "head", geometry: headOf(size, [0, 0], 0), stroke: drawn },
              } as const,
            ]
          : []),
      ],
      settle: { kind: "connect", label, ends: [from, to], connect: connect(bend, size, inset) },
    },
    "arrow",
  );
};
