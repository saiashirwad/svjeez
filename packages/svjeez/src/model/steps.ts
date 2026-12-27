import { SceneError } from "./scene-error";
import { easeAt, splitEase, staysInside } from "./ease-at";
import { DEFAULT_EASE, EPSILON, NUDGE, ease } from "./time";
import type { Ease, Seconds } from "./time";
import { isWhen, transitionInterval } from "../author/span";
import type { When } from "../author/span";
import type { TransitionOptions } from "../author/track";
import { num } from "./format";
import { isCurved, splitCurve } from "./curve";
import type { Controls } from "./curve";
import type { Animated, ClockMark, Key, Lane, Source, Vec } from "./ir";
import { sourceFrom } from "../author/identity";
import { caller } from "../svg/traced";
import { isLane } from "./lane";
import { endSlope, isCurveFn, isSpring, sampleCurve } from "../author/spring";
import type { Curve, Spring } from "../author/spring";
import { itemAt, lastOf } from "./array";
import { isPoint } from "./guards";

export interface Step<V> {
  readonly start: Seconds;
  readonly duration: Seconds;
  readonly ease: Curve;
  readonly values: Partial<V>;
  readonly restore?: ReadonlyArray<keyof V>;
  readonly until?: Seconds;
  /** Where the call that wrote it was, when tracing. */
  readonly source?: Source;
}

/** Options of `loop()`. */
export interface LoopOptions {
  /** Seconds into the cycle the loop starts at; the track at t shows the unshifted loop at t + phase. Default 0. */
  readonly phase?: Seconds;
}

export interface PassageData<V> {
  readonly initial: Partial<V>;
  readonly steps: ReadonlyArray<Step<V>>;
  readonly period?: Seconds;
  /** Where in its cycle a loop starts: the lane at t shows the unshifted loop at t + phase. */
  readonly phase?: Seconds;
  readonly rewind?: {
    readonly duration: Seconds;
    readonly ease: Curve;
    readonly source?: Source;
  };
  readonly repeated?: boolean;
}

const MAX_UNROLLED = 20_000;

const here = (): { readonly source?: Source } => {
  const at = caller();

  return at ? { source: sourceFrom(at) } : {};
};

const time = (value: Seconds, what: string): Seconds => {
  if (!Number.isFinite(value) || value < 0) {
    throw new SceneError(`${what} needs a finite, non-negative number of seconds, got ${value}.`);
  }

  return value;
};

const end = <V>(step: Step<V>): Seconds =>
  step.until === undefined
    ? step.start + step.duration
    : Math.min(step.start + step.duration, step.until);

const isUntil = (
  value: number | { readonly until: Seconds },
): value is { readonly until: Seconds } => typeof value === "object";

const names = <V extends object>(values: Partial<V>): Array<keyof V> => {
  const keys: Array<keyof V> = [];

  for (const key in values) {
    if (Object.hasOwn(values, key)) {
      keys.push(key);
    }
  }

  return keys;
};

const isDefined = <T>(value: T | undefined): value is Exclude<T, undefined> => value !== undefined;

const cuts = <V>(spring: Step<V>, later: Step<V>): boolean =>
  isSpring(spring.ease) && spring.start < later.start - EPSILON;

const when = <V>(step: Step<V>): string =>
  step.duration === 0 ? `at ${num(step.start)}s` : `from ${num(step.start)}s to ${num(end(step))}s`;

const collision = <V>(shared: keyof V, a: Step<V>, b: Step<V>): SceneError => {
  const [first, second] = a.start <= b.start ? [a, b] : [b, a];
  const what = shared === "value" ? "this track" : `\`${String(shared)}\` on this motion`;

  return new SceneError(
    `Two steps move ${what} at once: one ${when(first)}, and another ${when(second)}, before the first ends.`,
    `Start the later step at ${num(end(first))}s or later: the first step's span.end is where a step can start.`,
  );
};

export class Passage<V extends object> {
  constructor(readonly data: PassageData<V>) {}

  #with(patch: Partial<PassageData<V>>): Passage<V> {
    return new Passage({ ...this.data, ...patch });
  }

  to(values: Partial<V>, when: When, { curve = DEFAULT_EASE }: TransitionOptions = {}): Passage<V> {
    const interval = transitionInterval(when, curve, "to()");

    return this.#push({ ...interval, ease: curve, values, ...here() });
  }

  set(values: Partial<V>, when: When): Passage<V> {
    if (!isWhen(when)) {
      throw new SceneError(
        `set() takes when the cut happens as a span, got ${when === undefined ? "none" : JSON.stringify(when)}. Write .set(value, span(at)), or .set(value, step) to cut where a span starts.`,
      );
    }

    return this.#push({
      start: time(when.start, "set()"),
      duration: 0,
      ease: ease.hold,
      values,
      ...here(),
    });
  }

  loop(period: Seconds, options?: LoopOptions): Passage<V> {
    if (!(time(period, "loop()") > 0)) {
      throw new SceneError(`loop() needs a positive period, got ${period}.`);
    }
    const phase = options?.phase;

    if (phase !== undefined && !Number.isFinite(phase)) {
      throw new SceneError(`loop() needs a finite phase in seconds, got ${phase}.`);
    }
    const last = Math.max(0, ...this.data.steps.map(end));

    if (last > period + EPSILON) {
      const first = Math.min(...this.data.steps.map((step) => step.start));
      const lead = first > EPSILON ? `, and it starts at ${num(first)}s, not 0s` : "";

      throw new SceneError(
        `loop(${period}) is shorter than the motion, which runs until ${num(last)}s${lead}. A loop's period counts from 0s, not from the first step.`,
        first > EPSILON
          ? `Use loop(${num(last)}) or longer, or start the motion at 0s so the period only has to cover its ${num(last - first)}s (.repeat({ until }) repeats from the first step instead).`
          : `Use loop(${num(last)}) or longer, or shorten the motion.`,
      );
    }

    return this.#with({ period, ...(phase !== undefined && { phase }) });
  }

  repeat(times: number | { readonly until: Seconds }): Passage<V> {
    const { steps } = this.data;

    this.#open("repeat()");

    if (steps.length === 0) {
      throw new SceneError("repeat() needs a passage to repeat: write a transition first.");
    }

    if (isUntil(times)) {
      if (!Number.isFinite(times.until)) {
        throw new SceneError(`repeat() needs a finite until, got ${times.until}.`);
      }
    } else if (!Number.isInteger(times) || times < 1) {
      throw new SceneError(`repeat() needs a whole number of plays of 1 or more, got ${times}.`);
    }

    const from = Math.min(...steps.map((step) => step.start));
    const to = Math.max(...steps.map(end));
    const length = to - from;
    const limit = isUntil(times) ? times.until : Infinity;

    if (!(length > 0)) {
      throw new SceneError(
        `repeat() needs a passage with a length, but its steps start and end at ${from}s. Add a transition.`,
      );
    }

    if (limit !== Infinity && !(limit > to + EPSILON)) {
      throw new SceneError(
        `repeat({ until: ${limit} }) needs a time after the passage ends, at ${to}s.`,
      );
    }

    const passes = isUntil(times) ? Math.ceil((limit - from) / length - EPSILON) : times;

    if (passes * steps.length > MAX_UNROLLED) {
      throw new SceneError(
        `repeat() would unroll ${passes} passes of ${steps.length} steps one after another. Use .loop(period) for a motion that never stops.`,
      );
    }

    const touched = [...new Set(steps.flatMap((step) => names(step.values)))];
    const copies: Array<Step<V>> = [...steps];

    for (let pass = 1; pass < passes; pass++) {
      const shift = pass * length;

      copies.push({
        start: from + shift,
        duration: 0,
        ease: ease.hold,
        values: {},
        restore: touched,
      });

      for (const step of steps) {
        const start = step.start + shift;

        if (start >= limit - EPSILON) {
          continue;
        }
        const own = step.until === undefined ? Infinity : step.until + shift;
        const stop = start + step.duration > limit + EPSILON ? Math.min(own, limit) : own;

        copies.push(stop === Infinity ? { ...step, start } : { ...step, start, until: stop });
      }
    }

    return this.#with({ steps: copies, repeated: true });
  }

  rewind(duration: Seconds, { curve = DEFAULT_EASE }: TransitionOptions = {}): Passage<V> {
    if (!(time(duration, "rewind()") > 0)) {
      throw new SceneError(`rewind() needs a positive duration, got ${duration}.`);
    }

    this.#open("rewind()");

    return this.#with({ rewind: { duration, ease: curve, ...here() } });
  }

  #open(what: string): void {
    if (this.data.rewind) {
      throw new SceneError(`${what} can't follow rewind(), which runs to the end of the clock.`);
    }
  }

  #push(step: Step<V>): Passage<V> {
    const { period } = this.data;

    this.#open("A transition");

    if (period !== undefined && end(step) > period + EPSILON) {
      throw new SceneError(`A step ending at ${end(step)}s overruns loop(${period}).`);
    }

    for (const other of this.data.steps) {
      const shared = names(step.values).find((name) => name in other.values);

      if (
        shared &&
        step.start < end(other) - EPSILON &&
        other.start < end(step) - EPSILON &&
        !cuts(other, step) &&
        !cuts(step, other)
      ) {
        throw collision(shared, other, step);
      }
    }

    return this.#with({ steps: [...this.data.steps, step] });
  }
}

export const mapped = <V extends object, K extends keyof V, U>(
  data: PassageData<V>,
  name: K,
  change: (value: Exclude<V[K], undefined>) => U,
): PassageData<{ readonly value: U }> => {
  const pick = (values: Partial<V>): { readonly value?: U } => {
    const value = values[name];

    return isDefined<V[K]>(value) ? { value: change(value) } : {};
  };

  return {
    ...data,
    initial: pick(data.initial),
    steps: data.steps
      .filter((step) => name in step.values || step.restore?.includes(name))
      .map((step) =>
        step.restore
          ? { ...step, values: {}, restore: ["value"] as const }
          : {
              start: step.start,
              duration: step.duration,
              ease: step.ease,
              values: pick(step.values),
              ...(step.until !== undefined && { until: step.until }),
              ...(step.source && { source: step.source }),
            },
      ),
  };
};

interface ClipFrame {
  readonly label: string;
  readonly start: Seconds;
  readonly end: Seconds;
  readonly open: boolean;
}

interface Clock {
  readonly offset: Seconds;
  readonly end: Seconds;
  readonly clips: ReadonlyArray<ClipFrame>;
  /** The clock page code drives that this one counts on, with `start` as an absolute time in the scene. */
  readonly named?: ClockMark;
}

export interface Parts<T> {
  split(value: T): ReadonlyArray<number>;
  join(values: ReadonlyArray<number>): T;
}

export type Mix<T> = (a: T, b: T, amount: number, where: string) => T;

type Springy<T> = Mix<T> & { readonly parts: Parts<T> };

const isSpringy = <T>(mix: Mix<T>): mix is Springy<T> => "parts" in mix;

export const mixNumber: Springy<number> = Object.assign(
  (a: number, b: number, amount: number): number => a + (b - a) * amount,
  {
    parts: {
      split: (value: number) => [value],
      join: (values: ReadonlyArray<number>) => itemAt(values, 0),
    },
  },
);

export const mixVec: Springy<Vec> = Object.assign(
  (a: Vec, b: Vec, amount: number): Vec => [
    a[0] + (b[0] - a[0]) * amount,
    a[1] + (b[1] - a[1]) * amount,
  ],
  {
    parts: {
      split: (value: Vec) => value,
      join: (values: ReadonlyArray<number>): Vec => [itemAt(values, 0), itemAt(values, 1)],
    },
  },
);

/** `check` notes where each step was written, which is not part of its value. */
const valueOnly = <T>(key: string, value: T): T | undefined =>
  key === "source" ? undefined : value;

export const same = <T>(a: T, b: T): boolean =>
  a === b || JSON.stringify(a, valueOnly) === JSON.stringify(b, valueOnly);

export const noMix = <T>(a: T, b: T, _amount: number, where: string): T => {
  if (same(a, b)) {
    return a;
  }

  throw new SceneError(
    `${where} is cut partway through a transition, and only numbers and points can be cut there. Cut it between transitions.`,
  );
};

interface Held<T> {
  readonly t: Seconds;
  readonly value: T;
  readonly ease: Ease;
  readonly via?: Controls;
  readonly source?: Source;
}

interface Segment<T> {
  readonly start: Seconds;
  readonly duration: Seconds;
  readonly ease: Ease;
  readonly value: T;
  readonly via?: Controls;
  readonly source?: Source;
}

interface Written<T> {
  readonly segments: ReadonlyArray<Segment<T>>;
  readonly last: Seconds;
}

interface Moving {
  readonly at: Seconds;
  readonly velocity: () => ReadonlyArray<number>;
}

const componentsOf = <T>(mix: Mix<T>, where: string): Parts<T> => {
  if (!isSpringy(mix)) {
    throw new SceneError(
      `${where} moves on a spring, and a spring moves only numbers and points. Use an ease such as ease.out.`,
    );
  }

  return mix.parts;
};

const segmentsOf = <T>(
  initial: T,
  data: PassageData<{ readonly value: T }>,
  clockEnd: Seconds,
  mix: Mix<T>,
  where: string,
  curves: boolean,
): Written<T> => {
  const out: Array<Segment<T>> = [];
  let current = initial;
  let moving: Moving | undefined;
  let last = 0;
  let source: Source | undefined;

  const apply = (written: Segment<T>): void => {
    const from = current;
    const segment = source ? { ...written, source } : written;

    out.push(segment);
    current = segment.value;
    last = Math.max(last, segment.start + segment.duration);

    moving =
      segment.duration > 0
        ? {
            at: segment.start + segment.duration,
            velocity: () => {
              const parts = componentsOf(mix, where);
              const [a, b] = [parts.split(from), parts.split(segment.value)];
              const slope = endSlope(segment.ease) / segment.duration;

              return a.map((value, c) => (itemAt(b, c) - value) * slope);
            },
          }
        : undefined;
  };

  /** A CurveFn move, from `current`, as linear pieces through the curve's samples. `until` cuts it short. */
  const sweep = (fn: (p: number) => number, step: Step<{ readonly value: T }>, value: T): void => {
    const from = current;
    const share = Math.min(1, (end(step) - step.start) / step.duration);
    const samples = sampleCurve(fn).filter(([p]) => p <= share + EPSILON);

    if (share < 1 - EPSILON) {
      samples.push([share, fn(share)]);
    }

    samples.slice(1).forEach(([p, f], i) => {
      const [before] = itemAt(samples, i);

      apply({
        start: step.start + step.duration * before,
        duration: step.duration * (p - before),
        ease: ease.linear,
        value: p >= 1 - EPSILON ? value : mix(from, value, f, where),
      });
    });
  };

  const spring = (curve: Spring, start: Seconds, stop: Seconds, value: T, ends: boolean): void => {
    const parts = componentsOf(mix, where);
    const from = parts.split(current);

    const carried =
      moving && Math.abs(moving.at - start) <= EPSILON ? moving.velocity() : from.map(() => 0);

    const run = curve.run(from, parts.split(value), carried, stop - start, curves);

    if (ends && !run.settled) {
      throw new SceneError(
        `The spring on ${where} from ${num(start)}s needs ${num(Math.ceil(run.needs * 100) / 100)}s to settle, but its span is ${num(stop - start)}s. Give it a longer span, a stiffer or more damped spring, or cut it with a later step.`,
      );
    }

    run.keys.slice(1).forEach((key, index) => {
      const before = itemAt(run.keys, index);

      out.push({
        start: start + before.t,
        duration: key.t - before.t,
        ease: key.ease ?? DEFAULT_EASE,
        value: parts.join(key.values),
        ...(key.via && { via: key.via }),
        ...(source && { source }),
      });
    });

    current = parts.join(lastOf(run.keys).values);
    last = Math.max(last, stop);
    moving = run.settled ? undefined : { at: stop, velocity: () => run.velocity };
  };

  const steps = [...data.steps].sort((a, b) => a.start - b.start);

  steps.forEach((step, index) => {
    const value = step.values.value;
    const curve = step.ease;

    source = step.source;

    if (step.restore) {
      if (!same(current, initial)) {
        apply({ start: step.start, duration: 0, ease: ease.hold, value: initial });
      }
      moving = undefined;
    } else if (value === undefined) {
      return;
    } else if (isSpring(curve)) {
      const cut = steps[index + 1]?.start ?? Infinity;
      const close = step.start + step.duration;
      const stop = Math.min(close, cut, step.until ?? Infinity);

      spring(curve, step.start, stop, value, stop === close && cut > close + EPSILON);
    } else if (isCurveFn(curve)) {
      sweep(curve, step, value);
    } else if (step.until !== undefined && step.until < step.start + step.duration - EPSILON) {
      const progress = (step.until - step.start) / step.duration;
      const [head] = splitEase(curve, progress, "repeat({ until })");

      apply({
        start: step.start,
        duration: step.until - step.start,
        ease: head,
        value: mix(current, value, easeAt(curve, progress), "repeat({ until })"),
      });
    } else {
      apply({ start: step.start, duration: step.duration, ease: curve, value });
    }
  });

  if (data.rewind && !same(current, initial)) {
    const start = clockEnd - data.rewind.duration;
    const curve = data.rewind.ease;

    source = data.rewind.source;

    if (start < last - EPSILON) {
      throw new SceneError(
        `rewind(${data.rewind.duration}) on ${where} needs the last ${data.rewind.duration}s of its ${clockEnd}s clock, but the motion runs until ${last}s.`,
      );
    }

    if (isSpring(curve)) {
      spring(curve, start, clockEnd, initial, true);
    } else if (isCurveFn(curve)) {
      sweep(
        curve,
        { start, duration: data.rewind.duration, ease: curve, values: { value: initial } },
        initial,
      );
    } else {
      apply({ start, duration: data.rewind.duration, ease: curve, value: initial });
    }
  }

  return { segments: out, last };
};

const heldOf = <T>(
  initial: T,
  segments: ReadonlyArray<Segment<T>>,
  period: Seconds,
): Array<Held<T>> => {
  const keys: Array<Held<T>> = [{ t: 0, value: initial, ease: DEFAULT_EASE }];
  const nudge = period * NUDGE;
  let current = initial;

  for (const segment of segments) {
    const last = lastOf(keys);
    const contiguous = segment.start < last.t + nudge;

    if (segment.duration >= nudge) {
      const via = segment.via && { via: segment.via };
      const from = segment.source && { source: segment.source };

      if (contiguous) {
        keys[keys.length - 1] = {
          t: last.t,
          value: last.value,
          ease: segment.ease,
          ...via,
          ...from,
        };
      } else {
        keys.push({ t: segment.start, value: current, ease: segment.ease, ...via, ...from });
      }
      keys.push({ t: segment.start + segment.duration, value: segment.value, ease: DEFAULT_EASE });
    } else if (keys.length === 1 && segment.start === 0) {
      keys[0] = { ...last, value: segment.value };
    } else if (contiguous && last.t + nudge > period + EPSILON) {
      const before = keys.at(-2);

      // A set() already took the nudge before the end: this one at the same instant only replaces its value.
      if (before && before.t >= last.t - nudge - EPSILON) {
        keys[keys.length - 1] = { ...last, value: segment.value };
        current = segment.value;
        continue;
      }
      keys[keys.length - 1] = { ...last, t: last.t - nudge, ease: ease.hold };
      keys.push({ t: period, value: segment.value, ease: DEFAULT_EASE });
    } else {
      keys[keys.length - 1] = { ...last, ease: ease.hold };
      keys.push({
        t: contiguous ? last.t + nudge : segment.start,
        value: segment.value,
        ease: DEFAULT_EASE,
      });
    }

    current = segment.value;
  }

  if (lastOf(keys).t < period - EPSILON) {
    keys.push({ t: period, value: current, ease: DEFAULT_EASE });
  }

  return keys;
};

const splitAt = <T>(
  keys: ReadonlyArray<Held<T>>,
  t: Seconds,
  mix: Mix<T>,
  where: string,
): Array<Held<T>> => {
  const index = keys.findLastIndex((key) => key.t <= t + EPSILON);
  const from = itemAt(keys, index);
  const to = keys[index + 1];

  if (!to || Math.abs(from.t - t) <= EPSILON) {
    return [...keys];
  }

  const progress = (t - from.t) / (to.t - from.t);
  const moves = from.via !== undefined || !same(from.value, to.value);
  const [first, second] = moves ? splitEase(from.ease, progress, where) : [from.ease, from.ease];

  if (from.via) {
    const [a, b] = [from.value, to.value];

    if (!isPoint(a) || !isPoint(b)) {
      throw new TypeError("A curved lane requires point values");
    }

    const [head, at, tail] = splitCurve(a, from.via, b, easeAt(from.ease, progress));

    return [
      ...keys.slice(0, index),
      { ...from, ease: first, via: head },
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Only point lanes carry via; TS cannot express this relation on the generic Held<T>.
      { t, value: at as T, ease: second, via: tail },
      ...keys.slice(index + 1),
    ];
  }

  const value = moves ? mix(from.value, to.value, easeAt(from.ease, progress), where) : from.value;

  return [
    ...keys.slice(0, index),
    { ...from, ease: first },
    { t, value, ease: second },
    ...keys.slice(index + 1),
  ];
};

const rotated = <T>(
  keys: ReadonlyArray<Held<T>>,
  shift: Seconds,
  period: Seconds,
  mix: Mix<T>,
  where: string,
): Array<Held<T>> => {
  const nudge = period * NUDGE;
  const by = ((shift % period) + period) % period;

  if (by < nudge * 4 || period - by < nudge * 4) {
    return [...keys];
  }

  const wrap = period - by;
  const split = splitAt(keys, wrap, mix, where);

  const tail = split
    .filter((key) => key.t >= wrap - EPSILON)
    .map((key) => ({ ...key, t: key.t - wrap }));

  const front = split
    .filter((key) => key.t <= wrap + EPSILON)
    .map((key) => ({ ...key, t: key.t + by }));

  const [joinEnd, joinStart] = [lastOf(tail), itemAt(front, 0)];

  if (same(joinEnd.value, joinStart.value)) {
    return [...tail.slice(0, -1), ...front];
  }

  return [...tail.slice(0, -1), { ...joinEnd, t: by - nudge, ease: ease.hold }, ...front];
};

const reach = (
  clock: Clock,
  onClock: boolean,
  until: Seconds,
  duration: Seconds,
  period: Seconds,
  where: string,
): void => {
  if (!onClock) {
    if (until > period + EPSILON) {
      throw new SceneError(`${where} runs until ${num(until)}s, past its ${num(period)}s loop.`);
    }

    return;
  }

  for (const clip of [...clock.clips].reverse()) {
    if (!clip.open && until > clip.end + EPSILON) {
      throw new SceneError(
        `${where} runs until ${num(until - clip.start)}s, past the ${num(clip.end - clip.start)}s ${clip.label}. End it by then, or give the sequence a longer over.`,
      );
    }
  }

  if (until > duration + EPSILON) {
    const inside = clock.clips.at(-1);

    throw new SceneError(
      `${where} runs until ${num(until)}s${inside ? ` (${num(until - clock.offset)}s into ${inside.label})` : ""}, past the ${num(duration)}s scene. End it by then, or give scene() a longer duration.`,
    );
  }
};

/** Where a track was first read: tracks are read on one clock per scene, the clock of the node that reads them. */
export interface Reading {
  readonly offset: Seconds;
  /** The name of the page-driven clock it was read on, if it was read on one. */
  readonly clock?: string;
  readonly where: string;
}

export interface Timing {
  readonly duration: Seconds;
  readonly clock: Clock;
  readonly reads: Map<object, Reading>;
}

const costOf = (value: Animated<unknown>): number =>
  isLane(value) ? value.keys.reduce((sum, key) => sum + (key.via ? 1.5 : 1), 0) : 0;

export const laneOf = <T>(
  data: PassageData<{ readonly value: T }>,
  initial: T,
  timing: Timing,
  mix: Mix<T>,
  where: string,
  curves = false,
): Animated<T> => {
  const straight = written(data, initial, timing, mix, where, false);

  if (
    !curves ||
    (!data.steps.some((step) => isSpring(step.ease)) &&
      !(data.rewind && isSpring(data.rewind.ease)))
  ) {
    return straight;
  }
  const curved = written(data, initial, timing, mix, where, true);

  return isLane(curved) &&
    isCurved(curved.keys) &&
    curved.keys.every((key) => staysInside(key.ease)) &&
    costOf(curved) < costOf(straight)
    ? curved
    : straight;
};

const MAX_KEYS = 2000;

const snapPeriod = (period: Seconds, duration: Seconds): Seconds =>
  duration / Math.max(1, Math.round(duration / period));

const written = <T>(
  data: PassageData<{ readonly value: T }>,
  initial: T,
  { duration, clock }: Timing,
  mix: Mix<T>,
  where: string,
  curves: boolean,
): Animated<T> => {
  const first = data.initial.value ?? initial;
  const looped = data.period !== undefined;
  const period = data.period ?? duration;
  const offset = looped ? 0 : clock.offset;
  const snapped = looped ? snapPeriod(period, duration) : duration;

  const { segments, last } = segmentsOf(
    first,
    data,
    looped ? period : clock.end - clock.offset,
    mix,
    where,
    curves,
  );

  reach(clock, !looped, offset + last, duration, period, where);

  const held = heldOf(
    first,
    segments.map((segment) => ({ ...segment, start: segment.start + offset })),
    period,
  );

  const clockShift = looped && clock.offset > 0 ? ((clock.offset % snapped) / snapped) * period : 0;
  const phaseShift = looped && data.phase !== undefined ? -data.phase : 0;
  const totalShift = clockShift + phaseShift;

  const keys =
    looped && Math.abs(totalShift) > EPSILON
      ? rotated(
          held,
          totalShift,
          period,
          mix,
          data.phase !== undefined
            ? `A phase-shifted loop on ${where}`
            : `A loop on ${where} inside ${clock.clips.at(-1)?.label ?? "a sequence"}`,
        )
      : held;

  if (keys.length > MAX_KEYS) {
    throw new SceneError(
      `${where} has ${keys.length} keys; the cap is ${MAX_KEYS}.${data.repeated ? " repeat() unrolls every pass, so use .loop(period) for a motion that never stops." : ""}`,
    );
  }

  if (keys.every((key) => !key.via && same(key.value, first))) {
    return first;
  }

  const scale = snapped / period;

  const [head, next, ...rest] = keys.map((key, index): Key<T> => {
    const before = keys[index - 1];

    return before
      ? {
          t: key.t * scale,
          value: key.value,
          ease: before.ease,
          ...(before.via && { via: before.via }),
          ...(before.source && { source: before.source }),
        }
      : { t: key.t * scale, value: key.value };
  });

  if (!head || !next) {
    throw new Error("A moving lane must have at least two keys");
  }

  const lane: Lane<T> = { kind: "lane", keys: [head, next, ...rest] };

  return looped ? { ...lane, period: snapped } : lane;
};
