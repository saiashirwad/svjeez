/**
 * Property tests for svjeez with no browser.
 *
 * Random small scenes (nested groups of rects and ellipses whose offset, rotate, scale and opacity are static or
 * tracks with random steps, curves and loops) are lowered and emitted, and the emitted SVG is played by
 * css-interpreter.ts, which follows the CSS specs and knows nothing of svjeez. Three properties:
 *
 *   1. model = output: at every sampled time each shape's four corners and its alpha in the SVG are where
 *      placements(scene, t) says they are.
 *   2. prefix and playbackRate are invisible: emitting with { prefix, playbackRate: r } and playing at t / r gives the
 *      same picture as the plain file at t.
 *   3. the stylesheet is well-formed: stops are in 0..100 %, no stop is said twice in one @keyframes, and no NaN,
 *      undefined or Infinity is written anywhere.
 *
 * Run: cd packages/svjeez && bun test --conditions @svjeez/source ./tests/properties.test.ts
 * Replay a failure with SEED=<seed> (fast-check prints it), widen with RUNS=<n>.
 */
import { expect, test } from "bun:test";
import fc from "fast-check";
import { ease, ellipse, group, rect, scene, shape, span, track } from "svjeez";
import type { Child, Curve, Track, Vec } from "svjeez";
import { emitSvg, placements } from "svjeez/render";
import type { Model } from "svjeez/render";
import { apply, corners, interpret } from "./css-interpreter";
import type { Interpreted, Point } from "./css-interpreter";

// ---------------------------------------------------------------- a scene, as plain data that shrinks and prints

const TICK = 0.25;

const CURVES = {
  default: undefined,
  linear: ease.linear,
  in: ease.in,
  inOut: ease.inOut,
  pop: ease.pop,
  hold: ease.hold,
  steps3: ease.steps(3),
  straight: (progress: number) => progress,
  twice: (progress: number) => Math.min(1, 2 * progress),
} satisfies Record<string, Curve | undefined>;

type CurveName = keyof typeof CURVES;

interface StepSpec<T> {
  /** Ticks to wait after the step before. */
  readonly gap: number;
  /** Ticks it takes; 0 is a set(). */
  readonly ticks: number;
  readonly to: T;
  readonly curve: CurveName;
}

interface TrackSpec<T> {
  readonly from: T;
  readonly steps: ReadonlyArray<StepSpec<T>>;
  readonly loop: boolean;
}

type Anim<T> = T | TrackSpec<T>;

interface NodeSpec {
  readonly kind: "rect" | "ellipse" | "group";
  readonly size: Vec;
  readonly offset: Anim<Vec>;
  readonly rotate: Anim<number>;
  readonly scale: Anim<Vec>;
  readonly skew: Anim<number>;
  readonly opacity: Anim<number>;
  readonly children: ReadonlyArray<NodeSpec>;
}

interface SceneSpec {
  /** Ticks. */
  readonly duration: number;
  readonly loop: boolean;
  readonly nodes: ReadonlyArray<NodeSpec>;
}

const isTrack = <T>(value: Anim<T>): value is TrackSpec<T> =>
  typeof value === "object" && value !== null && "steps" in value;

// ---------------------------------------------------------------- generators

const animOf = <T>(value: fc.Arbitrary<T>): fc.Arbitrary<Anim<T>> =>
  fc.oneof(
    { withCrossShrink: true },
    { weight: 2, arbitrary: value },
    {
      weight: 3,
      arbitrary: fc.record({
        from: value,
        steps: fc.array(
          fc.record({
            gap: fc.integer({ min: 0, max: 3 }),
            ticks: fc.integer({ min: 0, max: 4 }),
            to: value,
            curve: fc.constantFrom("default", "linear", "in", "inOut", "pop", "hold", "steps3"),
          }),
          { minLength: 1, maxLength: 4 },
        ),
        loop: fc.boolean(),
      }),
    },
  );

const vec = fc.tuple(fc.integer({ min: -40, max: 160 }), fc.integer({ min: -40, max: 120 }));

const nodeOf = (depth: number): fc.Arbitrary<NodeSpec> =>
  fc.record({
    kind:
      depth > 0 ? fc.constantFrom("rect", "ellipse", "group") : fc.constantFrom("rect", "ellipse"),
    size: fc.tuple(fc.integer({ min: 4, max: 60 }), fc.integer({ min: 4, max: 60 })),
    offset: animOf(vec),
    rotate: animOf(fc.constantFrom(0, 15, 45, 90, -90, 180, 270, 360)),
    scale: animOf(fc.constantFrom<Vec>([1, 1], [0.5, 0.5], [1.5, 1.5], [2, 1], [1, 0.5], [-1, 1])),
    skew: fc.oneof(
      { withCrossShrink: true },
      { weight: 3, arbitrary: fc.constant(0) },
      { weight: 1, arbitrary: animOf(fc.constantFrom(0, 15, -20, 30)) },
    ),
    opacity: animOf(fc.constantFrom(1, 0, 0.25, 0.5)),
    children:
      depth > 0 ? fc.array(nodeOf(depth - 1), { minLength: 1, maxLength: 2 }) : fc.constant([]),
  });

const sceneOf: fc.Arbitrary<SceneSpec> = fc.record({
  duration: fc.integer({ min: 4, max: 24 }),
  loop: fc.boolean(),
  nodes: fc.array(nodeOf(2), { minLength: 1, maxLength: 3 }),
});

// ---------------------------------------------------------------- spec -> scene

/** The steps that fit in the scene, as [start, length] in seconds. */
const timed = <T>(spec: TrackSpec<T>, duration: number) => {
  let clock = 0;
  let setAt = -1;

  return spec.steps.flatMap((step) => {
    // One set() an instant: several at one time crashed emitSvg (the example at the end of this file).
    const start = clock + Math.max(step.gap, step.ticks === 0 && setAt === clock ? 1 : 0) * TICK;
    const end = start + step.ticks * TICK;

    if (end > duration) {
      return [];
    }
    clock = end;
    setAt = step.ticks === 0 ? end : -1;

    return [{ ...step, start, length: step.ticks * TICK }];
  });
};

/**
 * Durations are written in whole milliseconds, so a loop whose period is not one used to drift (see the test at the
 * end). `exact` keeps every period a whole millisecond at every playback rate the tests use.
 */
const authored = <T>(value: Anim<T>, duration: number, exact: boolean): T | Track<T> => {
  if (!isTrack(value)) {
    return value;
  }
  const steps = timed(value, duration);
  const end = Math.max(TICK, ...steps.map((step) => step.start + step.length));
  // A loop's period divides the scene and covers the motion: the shortest such period.
  const most = Math.floor(duration / end + 1e-9);
  const whole = (count: number): boolean => Number.isInteger((duration * 500) / count);
  const cycles = exact
    ? (Array.from({ length: most }, (_, index) => most - index).find(whole) ?? 1)
    : most;

  const made = steps.reduce((made, step) => {
    // SAFETY: Goal<T> is T for a number and T | Anchor for a point; no anchors are made here.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const to = step.to as never;

    return step.ticks === 0
      ? made.set(to, span(step.start, 0))
      : made.to(to, span(step.start, step.length), { curve: CURVES[step.curve] });
  }, track<T>(value.from));

  return value.loop && cycles >= 2 ? made.loop(duration / cycles) : made;
};

const build = (spec: SceneSpec, exact = true): Model.Scene => {
  const duration = spec.duration * TICK;

  const node = (each: NodeSpec, id: string): Child => {
    const common = {
      id,
      offset: authored(each.offset, duration, exact),
      rotate: authored(each.rotate, duration, exact),
      scale: authored(each.scale, duration, exact),
      skew: authored(each.skew, duration, exact),
      opacity: authored(each.opacity, duration, exact),
    };

    return each.kind === "group"
      ? group(
          common,
          each.children.map((child, index) => node(child, id + "_" + index)),
        )
      : shape({
          ...common,
          fill: "#3366cc",
          geometry:
            each.kind === "rect" ? rect(...each.size) : ellipse(each.size[0] / 2, each.size[1] / 2),
        });
  };

  return scene({ size: [240, 160], duration, loop: spec.loop, title: "property" }, () =>
    spec.nodes.map((each, index) => node(each, "n" + index)),
  );
};

// ---------------------------------------------------------------- the two readings of one moment

interface Reading {
  readonly corners: ReadonlyArray<Point>;
  readonly alpha: number;
}

const shapesOf = (model: Model.Scene): Array<Model.SceneNode> => {
  const walk = (node: Model.SceneNode): Array<Model.SceneNode> =>
    node.kind === "group" ? node.children.flatMap(walk) : [node];

  return walk(model.root).filter((node) => node.id !== undefined);
};

/** What the model says is drawn at t: every shape's corners on the canvas, and how much of it shows. */
const modelAt = (model: Model.Scene, t: number): Map<string, Reading> => {
  const placed = new Map(placements(model, t).map((each) => [each.key, each]));

  return new Map(
    shapesOf(model).map((node) => {
      const at = placed.get(node.key);

      if (!at) {
        throw new Error("No placement for " + node.key);
      }

      return [
        node.id ?? "",
        { corners: corners(at.frame).map((point) => apply(at.matrix, point)), alpha: at.opacity },
      ];
    }),
  );
};

/** What the emitted file draws at t, by the CSS rules alone. */
const svgAt = (played: Interpreted, ids: ReadonlyArray<string>, t: number): Map<string, Reading> =>
  new Map(
    ids.map((id) => {
      const marked = played.elements.find((el) => el.attrs["data-svz-id"] === id);

      if (!marked) {
        throw new Error("No element says data-svz-id=" + id);
      }
      const leaf = played.leafOf(marked);
      const matrix = played.matrixAt(leaf, t);

      return [
        id,
        {
          corners: corners(played.boxOf(leaf, t)).map((point) => apply(matrix, point)),
          alpha: played.alphaAt(leaf, t),
        },
      ];
    }),
  );

/** Canvas units a corner may be off by, and the alpha. The emitter rounds what it writes and folds near-straight keys. */
const NEAR = { corner: 0.75, alpha: 0.02 };

const apart = (a: Reading, b: Reading) => ({
  // Nothing of a shape at alpha 0 is drawn, so where it is does not matter.
  corner:
    a.alpha <= NEAR.alpha && b.alpha <= NEAR.alpha
      ? 0
      : Math.max(
          ...a.corners.map(([x, y], i) =>
            Math.hypot(
              x - (b.corners[i]?.[0] ?? Number.NaN),
              y - (b.corners[i]?.[1] ?? Number.NaN),
            ),
          ),
        ),
  alpha: Math.abs(a.alpha - b.alpha),
});

/** Moments off every tick, so no sample sits on a step's edge, where "just before" and "just after" both hold. */
const momentsOf = (spec: SceneSpec): Array<number> =>
  Array.from({ length: spec.duration * 2 }, (_, index) => (index * TICK) / 2 + 0.0371).filter(
    (t) => t < spec.duration * TICK,
  );

const runs = Number(process.env.RUNS ?? 300);
// A fixed seed by default keeps CI deterministic; set SEED to explore.
const seed = Number(process.env.SEED ?? 1);

/** fc.assert, with the failing check's own message under the counterexample (bun prints only the outer error). */
const holds = <T extends [unknown, ...Array<unknown>]>(property: fc.IProperty<T>): void => {
  const out = fc.check(property, { numRuns: runs, seed });

  if (out.failed) {
    throw new Error(
      "seed " +
        out.seed +
        ", shrunk " +
        out.numShrinks +
        " times\n" +
        String(out.errorInstance) +
        "\n\n" +
        JSON.stringify(out.counterexample),
    );
  }
  expect(out.failed).toBe(false);
};

/** The first shape the file draws away from where the model has it, or undefined when they agree at every moment. */
const mismatch = (
  model: Model.Scene,
  svg: string,
  moments: ReadonlyArray<number>,
): string | undefined => {
  const played = interpret(svg);
  const ids = shapesOf(model).map((node) => node.id ?? "");

  for (const t of moments) {
    const [expected, actual] = [modelAt(model, t), svgAt(played, ids, t)];

    for (const id of ids) {
      const [want, got] = [expected.get(id), actual.get(id)];

      if (!want || !got) {
        throw new Error("Missing " + id);
      }
      const off = apart(want, got);

      if (!(off.corner <= NEAR.corner && off.alpha <= NEAR.alpha)) {
        return (
          id +
          " at " +
          t +
          "s is " +
          off.corner.toFixed(3) +
          " units and " +
          off.alpha.toFixed(3) +
          " alpha off.\n" +
          "model " +
          JSON.stringify(want) +
          "\nsvg   " +
          JSON.stringify(got) +
          "\n" +
          svg
        );
      }
    }
  }

  return undefined;
};

test("the emitted SVG puts every shape where the model says, at every sampled time", () => {
  holds(
    fc.property(sceneOf, (spec) => {
      const model = build(spec);
      const found = mismatch(model, emitSvg(model, { ids: true }), momentsOf(spec));

      if (found !== undefined) {
        throw new Error(found);
      }
    }),
  );
});

test("a hair before and a hair after every step's edge, the file shows what the model shows", () => {
  holds(
    fc.property(sceneOf, (spec) => {
      const model = build(spec);
      // A stop is written to a thousandth of a percent of its period: ten times that is clear of the rounding.
      const hair = spec.duration * TICK * 1e-4;
      const edges = Array.from({ length: spec.duration - 1 }, (_, index) => (index + 1) * TICK);
      const found = mismatch(
        model,
        emitSvg(model, { ids: true }),
        edges.flatMap((t) => [t - hair, t + hair]),
      );

      if (found !== undefined) {
        throw new Error(found);
      }
    }),
  );
});

// The property is only worth its green if it goes red for a wrong file. Each damage below is one an emitter bug could
// do; of the scenes it changes at all, the property must notice nearly every one.
const DAMAGE = {
  "the default curve written as linear": (svg) =>
    svg.replaceAll("cubic-bezier(.23,1,.32,1)", "linear"),
  "a stop 5% late": (svg) =>
    svg.replace(
      /([,{}])(\d+(?:\.\d+)?)%(?=[,{])/,
      (_, lead, stop) => lead + Math.min(99.5, Number(stop) + 5) + "%",
    ),
  "the pivot left at the corner": (svg) =>
    svg
      .replace("transform-origin:center", "transform-origin:0 0")
      .replace(/transform-origin:[^;"]*px/, "transform-origin:0px 0px"),
  "a hidden stop left visible": (svg) => svg.replace("visibility:hidden", "visibility:visible"),
  "a translate off by 3 units": (svg) =>
    svg.replace(/translate:(-?[\d.]+)px/, (_, x) => "translate:" + (Number(x) + 3) + "px"),
} satisfies Record<string, (svg: string) => string>;

for (const [name, damage] of Object.entries(DAMAGE)) {
  test("the property notices " + name, () => {
    const specs = fc.sample(sceneOf, { numRuns: 300, seed: 7 });
    let [damaged, noticed] = [0, 0];

    for (const spec of specs) {
      const model = build(spec);
      const svg = emitSvg(model, { ids: true });
      const worse = damage(svg);

      if (worse !== svg) {
        damaged++;
        noticed += mismatch(model, worse, momentsOf(spec)) === undefined ? 0 : 1;
      }
    }
    console.log("  " + name + ": noticed " + noticed + " of " + damaged + " damaged files");
    expect(damaged).toBeGreaterThanOrEqual(5);
    expect(noticed / damaged).toBeGreaterThan(0.5);
  });
}

test("a prefix and a playback rate change no picture", () => {
  holds(
    fc.property(sceneOf, fc.constantFrom(0.5, 2), (spec, rate) => {
      const model = build(spec);
      const ids = shapesOf(model).map((node) => node.id ?? "");
      const plain = interpret(emitSvg(model, { ids: true }));
      const changed = interpret(emitSvg(model, { ids: true, prefix: "x-", playbackRate: rate }));

      for (const t of momentsOf(spec)) {
        const [before, after] = [svgAt(plain, ids, t), svgAt(changed, ids, t / rate)];

        for (const id of ids) {
          const off = apart(before.get(id)!, after.get(id)!);

          if (!(off.corner <= 0.05 && off.alpha <= 1e-3)) {
            // Both files round what they write the same way, so they agree far closer than either does with the model.
            throw new Error(
              id +
                " at " +
                t +
                "s moved " +
                off.corner +
                " units, " +
                off.alpha +
                " alpha at rate " +
                rate,
            );
          }
        }
      }
    }),
  );
});

test("every @keyframes is well-formed and nothing unwritable is written", () => {
  holds(
    fc.property(sceneOf, (spec) => {
      const svg = emitSvg(build(spec), { ids: true });

      if (/NaN|undefined|Infinity|\[object/.test(svg)) {
        throw new Error("The SVG says " + /NaN|undefined|Infinity|\[object/.exec(svg)?.[0]);
      }

      for (const [name, frames] of interpret(svg).keyframes) {
        const offsets = frames.map((frame) => frame.offset);

        if (
          offsets.some((offset) => !(offset >= 0 && offset <= 1)) ||
          new Set(offsets).size !== offsets.length
        ) {
          throw new Error("@keyframes " + name + " has stops " + offsets.join(", "));
        }
      }
    }),
  );
});

// ---------------------------------------------------------------- runs the emitter thins

/**
 * A run of keys the emitter writes as one segment: to()s of one slope, a curve function that is straight (or straight
 * in two pieces), holds evenly spaced in time and value. "bent" is a run of to()s with one key off the line, which the
 * emitter must keep.
 */
interface RunSpec {
  readonly kind: "chain" | "straight" | "twice" | "stairs" | "bent";
  /** Ticks before the run starts. */
  readonly wait: number;
  readonly count: number;
  /** Ticks each key of the run takes. */
  readonly ticks: number;
  readonly slope: number;
}

const runOf: fc.Arbitrary<RunSpec> = fc.record({
  kind: fc.constantFrom("chain", "straight", "twice", "stairs", "bent"),
  wait: fc.integer({ min: 0, max: 4 }),
  count: fc.integer({ min: 2, max: 12 }),
  ticks: fc.integer({ min: 1, max: 3 }),
  slope: fc.integer({ min: -3, max: 3 }),
});

const RUN_TICKS = 4 + 12 * 3 + 1;

const runTrack = <T>(run: RunSpec, at: (step: number) => T): Track<T> => {
  // SAFETY: Goal<T> is T for a number and T | Anchor for a point; no anchors are made here.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const goal = (step: number) => at(step) as never;
  const start = run.wait * TICK;
  const each = run.ticks * TICK;

  return run.kind === "straight" || run.kind === "twice"
    ? track(at(0)).to(goal(run.count), span(start, run.count * each), { curve: CURVES[run.kind] })
    : Array.from({ length: run.count }, (_, index) => index + 1).reduce(
        (made, step) =>
          made.to(goal(step), span(start + (step - 1) * each, each), {
            curve: run.kind === "stairs" ? ease.hold : ease.linear,
          }),
        track(at(0)),
      );
};

/** One rect per run set: its offset, rotate, scale and opacity each follow a run. */
const runScene = (nodes: ReadonlyArray<ReadonlyArray<RunSpec>>, loop: boolean): Model.Scene => {
  const value = (run: RunSpec, base: number, unit: number) => (step: number) =>
    base +
    run.slope * unit * step +
    (run.kind === "bent" && step === Math.floor(run.count / 2) ? unit * 0.3 : 0);

  return scene({ size: [240, 160], duration: RUN_TICKS * TICK, loop, title: "runs" }, () =>
    nodes.map(([offset, rotate, scale, opacity], index) =>
      shape({
        id: "r" + index,
        fill: "#3366cc",
        geometry: rect(40, 30),
        ...(offset && {
          offset: runTrack<Vec>(offset, (step) => {
            const x = value(offset, 60, 7)(step);

            return [x, 40 + x / 2];
          }),
        }),
        ...(rotate && { rotate: runTrack(rotate, value(rotate, 0, 9)) }),
        ...(scale && { scale: runTrack(scale, value(scale, 1, 0.03)) }),
        ...(opacity && { opacity: runTrack(opacity, value(opacity, 0.5, 0.01)) }),
      }),
    ),
  );
};

test("long straight and evenly stepped runs are written in few stops, and play as the model says", () => {
  // Printed values are off by half a digit and thinning may add half a digit more: far below these.
  const tight = { corner: 0.1, alpha: 0.0015 };
  const hair = RUN_TICKS * TICK * 1e-4;
  const moments = Array.from({ length: RUN_TICKS * 8 }, (_, index) => (index * TICK) / 8 + 0.0123);
  const edges = Array.from({ length: RUN_TICKS - 1 }, (_, index) => (index + 1) * TICK).flatMap(
    (t) => [t - hair, t + hair],
  );

  holds(
    fc.property(
      fc.array(fc.array(runOf, { minLength: 1, maxLength: 4 }), { minLength: 1, maxLength: 3 }),
      fc.boolean(),
      (nodes, loop) => {
        const model = runScene(nodes, loop);
        const svg = emitSvg(model, { ids: true });
        const played = interpret(svg);
        const ids = shapesOf(model).map((node) => node.id ?? "");

        for (const t of [...moments, ...edges]) {
          const [expected, actual] = [modelAt(model, t), svgAt(played, ids, t)];

          for (const id of ids) {
            const off = apart(expected.get(id)!, actual.get(id)!);

            if (!(off.corner <= tight.corner && off.alpha <= tight.alpha)) {
              throw new Error(
                id +
                  " at " +
                  t +
                  "s is " +
                  off.corner +
                  " units, " +
                  off.alpha +
                  " alpha off.\n" +
                  svg,
              );
            }
          }
        }

        for (const [name, frames] of played.keyframes) {
          // A run is at most 4 stops (its start, a stop just before a hold ends, its end, 100%); a bent one 4 more.
          if (frames.length > 10) {
            throw new Error("@keyframes " + name + " has " + frames.length + " stops.\n" + svg);
          }
        }
      },
    ),
  );
});

// ---------------------------------------------------------------- what the properties found

const laps = (spec: SceneSpec, exact: boolean): void => {
  const model = build({ ...spec, loop: true }, exact);
  const ids = shapesOf(model).map((node) => node.id ?? "");
  const played = interpret(emitSvg(model, { ids: true }));
  const lap = spec.duration * TICK;

  for (const t of momentsOf(spec)) {
    // Five minutes in: the picture of a looping scene is the picture of its first lap.
    const [first, later] = [
      svgAt(played, ids, t),
      svgAt(played, ids, t + Math.round(300 / lap) * lap),
    ];

    for (const id of ids) {
      const off = apart(first.get(id)!, later.get(id)!);

      if (!(off.corner <= NEAR.corner && off.alpha <= NEAR.alpha)) {
        throw new Error(
          id +
            " at " +
            t +
            "s is " +
            off.corner.toFixed(2) +
            " units, " +
            off.alpha.toFixed(2) +
            " alpha from where it was on the first lap.",
        );
      }
    }
  }
};

test("a looping scene shows the same picture five minutes in, when every period is a whole millisecond", () => {
  holds(fc.property(sceneOf, (spec) => laps(spec, true)));
});

// FOUND, now fixed: animation-duration is written to the millisecond, so a track.loop(1 / 3) in a 1s scene ran at 0.333s
// beside the scene's 1s and gained a millisecond a lap on everything else. The model says they stay in step.
test("FOUND: a looping scene shows the same picture five minutes in, whatever its periods", () => {
  holds(fc.property(sceneOf, (spec) => laps(spec, false)));
});

// FOUND, now fixed: scene() takes this track, and emitSvg threw a bare Error ("Two keys of opacity are too close to tell apart").
test("FOUND: two set()s at the instant a loop wraps can be emitted", () => {
  const model = scene({ size: [240, 160], duration: 0.25, title: "property" }, () =>
    shape({
      fill: "#3366cc",
      geometry: rect(4, 4),
      opacity: track(1).to(1, span(0, 0.25)).set(0.5, span(0.25, 0)).set(1, span(0.25, 0)),
    }),
  );

  expect(() => emitSvg(model)).not.toThrow();
});
