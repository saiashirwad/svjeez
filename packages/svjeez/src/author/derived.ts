import { SceneError } from "../model/scene-error";
import { EPSILON, ease } from "../model/time";
import type { Seconds } from "../model/time";
import type { Animated, Key, Lane, Vec } from "../model/ir";
import { isLane } from "../model/lane";
import type { Anchor } from "./refs";
import { breaksOf, follow, laneFrom, valueAt } from "../model/sample";
import { laneOf, mixNumber, mixVec, same } from "../model/steps";
import type { Mix, Parts, Timing } from "../model/steps";
import { isTrack, passageOf, readOf } from "./track";
import type { Anim, Track } from "./track";
import { Window, ramp, windowLane } from "./window";
import { isNumber } from "../model/guards";

export interface MapOptions {
  readonly tolerance?: number;
}

export type Source = number | Vec | Track<number> | Track<Vec> | Derived<number> | Derived<Vec>;

type Read = number | Vec;

type Base = number | Vec | Track<number> | Track<Vec> | Window;

/** Internal sampled arrays must retain the indices established by their source arrays. */
const requiredAt = <T>(values: ReadonlyArray<T>, index: number): T => {
  const value = values[index];
  if (value === undefined) {
    throw new SceneError(`A derived track is missing its sampled value at index ${index}.`);
  }
  return value;
};

const numberRead = (value: Read | undefined): number => {
  if (!isNumber(value)) {
    throw new SceneError("A track window needs a numeric sample.");
  }
  return value;
};

const isWindow = (source: Base): source is Window =>
  // Windows carry their own mapping implementation and must remain nominal.
  // oxlint-disable-next-line @nkzw/no-instanceof
  source instanceof Window;

export class Derived<T> {
  readonly sources: ReadonlyArray<Base>;
  readonly read: (values: ReadonlyArray<Read>) => T;
  readonly tolerance: number | undefined;

  constructor(
    sources: ReadonlyArray<Base>,
    read: (values: ReadonlyArray<Read>) => T,
    tolerance?: number,
  ) {
    if (tolerance !== undefined && !(tolerance > 0 && Number.isFinite(tolerance))) {
      throw new SceneError(`A derived track needs a positive tolerance, got ${tolerance}.`);
    }
    this.sources = sources;
    this.read = read;
    this.tolerance = tolerance;
  }

  map<const U>(fn: (value: T) => U, options: MapOptions = {}): Derived<U> {
    return new Derived(
      this.sources,
      (values) => fn(this.read(values)),
      options.tolerance ?? this.tolerance,
    );
  }

  with<const S extends ReadonlyArray<Source>>(
    this: T extends Read ? Derived<T> : never,
    ...others: S
  ): Together<[T, ...ValuesOf<S>]> {
    // SAFETY: the receiver constraint limits T to numbers or points; Together retains each source's type and position.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return together([this as Derived<number>, ...others]) as Together<[T, ...ValuesOf<S>]>;
  }

  window(this: T extends number ? Derived<T> : never, from: number, to: number): Derived<number> {
    return within(this, from, to);
  }
}

export const isDerived = <T>(value: Anim<T> | Anchor | undefined): value is Derived<T> =>
  // Derived's implementation, rather than a structural lookalike, supplies the reader.
  // oxlint-disable-next-line @nkzw/no-instanceof
  value instanceof Derived;

/** A value, track or derived track read through fn: a plain value is mapped now, a timeline stays one. */
export const through = <T, U>(
  value: T | Derived<T> | ([T] extends [Read] ? Track<T> : never),
  fn: (value: T) => U,
): Anim<U> =>
  isTrack<T>(value) ? mappedTrack(value, fn, {}) : isDerived<T>(value) ? value.map(fn) : fn(value);

const startOf = (source: Base): Read =>
  isWindow(source)
    ? source.of(restOf(source.track))
    : // SAFETY: a source track holds numbers or points, the values read() takes.
      isTrack(source)
      ? restOf<Read>(source)
      : source;

/** The value an animated prop starts from, at the start of its clock. */
export const restOf = <T>(value: Anim<T>): T => {
  if (isTrack(value)) {
    // Track construction always stores value; Partial in Passage also permits an absent property.
    // T itself may be undefined, so testing the value would reject a valid initial value.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return passageOf(value).data.initial.value as T;
  }

  if (!isDerived(value)) {
    return value;
  }

  return value.read(value.sources.map(startOf));
};

const isDerivedSource = (source: Source): source is Derived<number> | Derived<Vec> =>
  isDerived<Read>(source);

type ValueOf<S> = S extends Track<infer T> ? T : S extends Derived<infer T> ? T : S;

export type ValuesOf<S extends ReadonlyArray<unknown>> = {
  -readonly [K in keyof S]: ValueOf<S[K]>;
};

export interface Together<V extends ReadonlyArray<unknown>> {
  map<const U>(fn: (...values: V) => U, options?: MapOptions): Derived<U>;
}

export const together = <const S extends ReadonlyArray<Source>>(
  sources: S,
): Together<ValuesOf<S>> => {
  for (const source of sources) {
    if (isTrack<unknown>(source) && !readable(passageOf<unknown>(source).data.initial.value)) {
      throw new SceneError("with() needs number or point tracks.");
    }
  }

  return { map: (fn, options = {}) => derive(sources, fn, options) };
};

const derive = <const S extends ReadonlyArray<Source>, U>(
  sources: S,
  fn: (...values: ValuesOf<S>) => U,
  options: MapOptions,
): Derived<U> => {
  const flat: Array<Base> = [];

  const readers = sources.map((source): ((values: ReadonlyArray<Read>) => Read) => {
    const from = flat.length;

    if (isDerivedSource(source)) {
      flat.push(...source.sources);
      const count = source.sources.length;

      return (values) => source.read(values.slice(from, from + count));
    }

    flat.push(source);

    return (values) => requiredAt(values, from);
  });

  return new Derived(
    flat,
    // SAFETY: each reader gives the value of the source in its place, so the list is the tuple S names.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    (values) => fn(...(readers.map((reader) => reader(values)) as ValuesOf<S>)),
    options.tolerance,
  );
};

export const mappedTrack = <T, U>(
  source: Track<T>,
  fn: (value: T) => U,
  options: MapOptions,
): Derived<U> => {
  if (!readable(passageOf(source).data.initial.value)) {
    throw new SceneError(
      "map() needs a number or point track. Map numeric progress to the value you need.",
    );
  }

  return new Derived(
    // SAFETY: the initial value is checked above; lowering checks every sampled value before reading it.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    [source as Track<number>],
    // SAFETY: the one value read is the source's, a T.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    ([value]) => fn(value as T),
    options.tolerance,
  );
};

/**
 * A value's progress between `from` and `to`, from 0 to 1 and held outside: a draw timeline seen as one part's own.
 * A track's window is exact and cheap, where a map() of it is sampled.
 */
export function within(
  value: Track<number> | Derived<number>,
  from: number,
  to: number,
): Derived<number>;
export function within(value: Anim<number>, from: number, to: number): Anim<number>;
export function within(value: Anim<number>, from: number, to: number): Anim<number> {
  if (!(from < to)) {
    throw new SceneError(
      `A window runs from ${from} to ${to}, which is not a span.`,
      "Give a start below its end, as in track.window(draw, 0.2, 0.8).",
    );
  }

  if (isTrack(value)) {
    return new Derived([new Window(value, from, to)], ([progress]) => numberRead(progress));
  }

  if (isDerived(value)) {
    return value.map((progress) => ramp(progress, from, to));
  }

  return ramp(value, from, to);
}

const readable = (value: unknown): value is Read =>
  isNumber(value)
    ? Number.isFinite(value)
    : Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);

const mixRead: Mix<Read> & { readonly parts: Parts<Read> } = Object.assign(
  (a: Read, b: Read, amount: number): Read =>
    isNumber(a) && isNumber(b)
      ? mixNumber(a, b, amount, "a derived track")
      : !isNumber(a) && !isNumber(b)
        ? mixVec(a, b, amount, "a derived track")
        : a,
  {
    parts: {
      split: (value: Read): ReadonlyArray<number> => (isNumber(value) ? [value] : value),
      join: (values: ReadonlyArray<number>): Read =>
        values.length === 1
          ? requiredAt(values, 0)
          : [requiredAt(values, 0), requiredAt(values, 1)],
    },
  },
);

const blendRead = (a: Read, b: Read, amount: number): Read =>
  mixRead(a, b, amount, "a derived track");

interface Flat {
  readonly numbers: ReadonlyArray<number>;
  readonly shape: string;
}

const flatten = <T>(value: T, where: string): Flat => {
  const numbers: Array<number> = [];

  const shape = JSON.stringify(value, <P>(_key: string, part: P): P | number => {
    if (!isNumber(part)) {
      return part;
    }

    if (!Number.isFinite(part)) {
      throw new SceneError(
        `${where} is derived to ${part} at some moment. Keep the mapping finite.`,
      );
    }
    numbers.push(part);

    return 0;
  });

  return { numbers, shape };
};

const rebuild = <T>(shape: string, numbers: ReadonlyArray<number>): T => {
  let next = 0;
  const value: unknown = JSON.parse(shape, <P>(_key: string, part: P): P | number =>
    isNumber(part) ? requiredAt(numbers, next++) : part,
  );

  // The shape and numeric slots come from flatten<T>; JSON's return type cannot retain T.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return value as T;
};

const sameKeys = (a: Lane<Read>, b: Lane<Read>): boolean =>
  a.period === b.period &&
  a.keys.length === b.keys.length &&
  a.keys.every((key, i) => {
    const other = b.keys[i];
    return (
      other !== undefined &&
      Math.abs(key.t - other.t) <= EPSILON &&
      JSON.stringify(key.ease) === JSON.stringify(other.ease)
    );
  });

const probes = (key: Key<Read>): Array<number> => {
  const curve = key.ease;
  const count = curve?.kind === "steps" ? curve.count : 8;

  return Array.from({ length: Math.min(count, 64) - 1 }, (_, i) => (i + 1) / Math.min(count, 64));
};

const near = (a: number, b: number): boolean =>
  Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

const affine = <T>(
  lanes: ReadonlyArray<Animated<Read>>,
  out: (values: ReadonlyArray<Read>) => T,
  where: string,
): Animated<T> | undefined => {
  const moving = lanes.filter((lane) => isLane(lane));
  const first = moving[0];

  if (!first || !moving.every((lane) => sameKeys(first, lane))) {
    return undefined;
  }

  const at = (i: number): Array<Read> =>
    lanes.map((lane) => (isLane(lane) ? requiredAt(lane.keys, i).value : lane));

  const mapped = first.keys.map((_, i) => flatten(out(at(i)), where));

  for (let i = 1; i < first.keys.length; i++) {
    const [a, b] = [at(i - 1), at(i)];
    const [fa, fb] = [requiredAt(mapped, i - 1), requiredAt(mapped, i)];

    if (fa.shape !== fb.shape) {
      return undefined;
    }

    for (const u of probes(requiredAt(first.keys, i))) {
      const mid = flatten(out(a.map((value, s) => blendRead(value, requiredAt(b, s), u))), where);

      if (
        mid.shape !== fa.shape ||
        !mid.numbers.every((value, c) =>
          near(
            value,
            requiredAt(fa.numbers, c) + (requiredAt(fb.numbers, c) - requiredAt(fa.numbers, c)) * u,
          ),
        )
      ) {
        return undefined;
      }
    }
  }

  const [head, next, ...rest] = first.keys.map((key, i): Key<T> => {
    const flat = requiredAt(mapped, i);
    return { ...key, value: rebuild<T>(flat.shape, flat.numbers) };
  });
  if (!head || !next) {
    throw new SceneError("An animated lane needs at least two keys.");
  }
  const initial = requiredAt(mapped, 0);

  if (
    mapped.every(
      ({ numbers, shape }) =>
        shape === initial.shape && numbers.every((n, c) => n === initial.numbers[c]),
    )
  ) {
    return head.value;
  }

  const lane: Lane<T> = { kind: "lane", keys: [head, next, ...rest] };

  return first.period === undefined ? lane : { ...lane, period: first.period };
};

const MEASURE = 60;

/** One step of an 8-bit color channel: a color mapped through hex rounding moves in steps this size, which no fit should chase. */
const BYTE = 1 / 255;

const COLOR_SHAPE = "[0,0,0,0]";

const sampledLane = <T>(
  lanes: ReadonlyArray<Animated<Read>>,
  out: (values: ReadonlyArray<Read>) => T,
  window: Seconds,
  period: Seconds | undefined,
  tolerance: number | undefined,
  where: string,
  curves: boolean,
): Animated<T> => {
  const shape = flatten(out(lanes.map((lane) => valueAt(lane, 0, blendRead))), where).shape;

  const at = (t: Seconds): ReadonlyArray<number> => {
    const flat = flatten(out(lanes.map((lane) => valueAt(lane, t, blendRead))), where);

    if (flat.shape !== shape) {
      throw new SceneError(
        `${where} is derived to values of different shapes over time, such as two kinds of geometry. Derive one kind with the same number of points.`,
      );
    }

    return flat.numbers;
  };

  const count = Math.max(2, Math.ceil(window * MEASURE));
  const seen = Array.from({ length: count + 1 }, (_, i) => at((window * i) / count));

  const range = Math.max(
    0,
    ...requiredAt(seen, 0).map(
      (_, c) =>
        Math.max(...seen.map((v) => requiredAt(v, c))) -
        Math.min(...seen.map((v) => requiredAt(v, c))),
    ),
  );

  const keys = follow(
    at,
    breaksOf(lanes, window),
    tolerance ?? Math.min(0.05, Math.max(range * 1e-3, shape.includes(COLOR_SHAPE) ? BYTE : 1e-6)),
    [],
    lanes,
    curves && shape === "[0,0]",
  );

  const lane = laneFrom(keys, (numbers): T => rebuild<T>(shape, numbers));

  return period === undefined || !isLane(lane) ? lane : { ...lane, period };
};

/** How long a lane moves for: from its first key that changes the value to its last, or its whole period. */
const movesFor = (lane: Animated<Read>): Seconds => {
  if (!isLane(lane)) {
    return 0;
  }

  if (lane.period !== undefined) {
    return lane.period;
  }

  const { keys } = lane;

  let start: Seconds | undefined;
  let end = 0;
  let previous = keys[0];
  for (const key of keys.slice(1)) {
    if (key.via !== undefined || !same(key.value, previous.value)) {
      start ??= previous.t;
      end = key.t;
    }
    previous = key;
  }
  return start === undefined ? 0 : end - start;
};

const COLOR = /^\[0,0,0,0\]$|^\{"kind":"token","name":".*"\}$/;

const steppedLane = <T>(
  lanes: ReadonlyArray<Animated<Read>>,
  out: (values: ReadonlyArray<Read>) => T,
  window: Seconds,
  period: Seconds | undefined,
  where: string,
): Animated<T> | undefined => {
  const at = (t: Seconds): T => out(lanes.map((lane) => valueAt(lane, t, blendRead)));
  const count = Math.max(2, Math.ceil(window * MEASURE));
  const times = Array.from({ length: count + 1 }, (_, i) => (window * i) / count);
  const values = times.map(at);
  const ids = values.map((value) => JSON.stringify(value));
  const changes = ids.flatMap((id, i) => (i > 0 && id !== ids[i - 1] ? [i] : []));

  // Steps are few next to the time the sources move in, not the whole scene: a ride across 7 s of a 70 s scene
  // changes at every sample, so it is motion, not steps.
  const active = Math.min(window, Math.max(0, ...lanes.map(movesFor)));

  if (changes.length === 0 || changes.length > Math.max(2, Math.ceil(active * MEASURE)) / 8) {
    return undefined;
  }
  const shape = flatten(values[0], where).shape;

  if (
    !values.every((value) => {
      const own = flatten(value, where).shape;

      return own === shape || (COLOR.test(own) && COLOR.test(shape));
    })
  ) {
    return undefined;
  }

  const keys = changes.map((i): Key<T> => {
    let [low, high] = [requiredAt(times, i - 1), requiredAt(times, i)];

    for (let step = 0; step < 40 && high - low > EPSILON; step++) {
      const mid = (low + high) / 2;

      if (JSON.stringify(at(mid)) === ids[i - 1]) {
        low = mid;
      } else {
        high = mid;
      }
    }

    return { t: high, value: requiredAt(values, i), ease: ease.hold };
  });

  const blip = window * 1e-5;
  const head: Key<T> = { t: 0, value: requiredAt(values, 0) };
  const kept: Array<Key<T>> = [head];
  let last = head;

  for (const [i, key] of keys.entries()) {
    const after = keys[i + 1];

    if (after !== undefined && after.t - key.t < blip) {
      continue;
    }
    const before = keys[i - 1];

    if (
      before !== undefined &&
      key.t - before.t < blip &&
      JSON.stringify(key.value) === JSON.stringify(last.value)
    ) {
      continue;
    }
    kept.push(key);
    last = key;
  }

  const [next, ...rest] = kept.slice(1);

  if (!next) {
    return undefined;
  }
  const lane: Lane<T> = { kind: "lane", keys: [head, next, ...rest] };

  return period === undefined ? lane : { ...lane, period };
};

/** A track's lane seen through a window: cut exactly where it can be, sampled where it cannot. */
const windowed = (
  lane: Animated<Read>,
  window: Window,
  timing: Timing,
  where: string,
): Animated<Read> => {
  // SAFETY: a window is of a number track, so its lane holds numbers.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const numbers = lane as Animated<number>;

  if (!isLane(numbers)) {
    return window.of(numbers);
  }
  const exact = windowLane(numbers, window);

  if (exact !== undefined) {
    return exact;
  }
  const period = numbers.period;

  return sampledLane(
    [numbers],
    ([progress]) => window.of(numberRead(progress)),
    period ?? timing.duration,
    period,
    undefined,
    where,
    false,
  );
};

const isBaseTrack = (source: Base): source is Track<number> | Track<Vec> | Window =>
  isWindow(source) || isTrack(source);

export const derivedOf = <A, T>(
  value: Derived<A>,
  change: (value: A) => T,
  timing: Timing,
  where: string,
  curves = false,
): Animated<T> => {
  const lanes = value.sources.map((source): Animated<Read> => {
    if (!isBaseTrack(source)) {
      return source;
    }
    const track = isWindow(source) ? source.track : source;
    const { data } = readOf<Read>(track, timing, `a track that ${where} is derived from`);
    const first = data.initial.value;

    if (first === undefined || !readable(first)) {
      throw new SceneError(
        `${where} is derived from a track of something other than numbers or points. Derive from a number or point track, and map it to the value you need.`,
      );
    }

    const lane = laneOf(data, first, timing, mixRead, `a track that ${where} is derived from`);

    return isWindow(source) ? windowed(lane, source, timing, where) : lane;
  });

  const out = (values: ReadonlyArray<Read>): T => change(value.read(values));
  const moving = lanes.filter((lane) => isLane(lane));

  const first = moving[0];
  if (!first) {
    return out(lanes.map((lane) => valueAt(lane, 0, blendRead)));
  }
  const kept = affine(lanes, out, where);

  if (kept !== undefined) {
    return kept;
  }
  const { period } = first;
  const shared = period !== undefined && moving.every((lane) => lane.period === period);

  const stepped = steppedLane(
    lanes,
    out,
    shared ? period : timing.duration,
    shared ? period : undefined,
    where,
  );

  if (stepped !== undefined) {
    return stepped;
  }

  return sampledLane(
    lanes,
    out,
    shared ? period : timing.duration,
    shared ? period : undefined,
    value.tolerance,
    where,
    curves,
  );
};
