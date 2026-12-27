import { SceneError } from "../model/scene-error";
import { DEFAULT_EASE, EPSILON, ease } from "../model/time";
import type { Seconds } from "../model/time";
import { num } from "../model/format";
import { checkWindow, span } from "./span";
import type { Span, When } from "./span";
import type { Vec } from "../model/ir";
import type { Curve } from "./spring";
import { isAnchor } from "./refs";
import type { Anchor } from "./refs";
import type { Geometry } from "./values";
import { Passage } from "../model/steps";
import type { LoopOptions, Timing } from "../model/steps";
import { mappedTrack, through, together, within } from "./derived";
import type { Derived, MapOptions, Source, Together, ValuesOf } from "./derived";
import { timeAt as findTimeAt } from "./window";
import { isString } from "../model/guards";

/** What a step of a track can go to: a point track can also go to an anchor, resolved after layout. */
export type Goal<T> = T extends Vec ? T | Anchor : T;

export interface TransitionOptions {
  readonly curve?: Curve | undefined;
}

/**
 * A timeline nodes read. A track is a value: `to`, `set`, `loop`, `repeat` and `rewind` each return a new track with
 * that step added, and leave the one they are called on as it was.
 */
export interface Track<T> {
  /** The span of the last step. */
  readonly span: Span;
  to(value: Goal<T>, when: When, options?: TransitionOptions): Track<T>;
  set(value: Goal<T>, when: When): Track<T>;
  /**
   * Repeats the clock's first `period` seconds forever: the cycle is [0, period), counted from 0s and not from the
   * first step, so a motion that starts at 0.4s waits 0.4s in every cycle. The motion must end within the period (a
   * longer one is an error); the track holds its last value until the cycle restarts, and the period snaps to divide
   * the scene's duration. For "this motion again, back to back, from where it starts" use `repeat()`.
   *
   * `{ phase }` (seconds, any sign, wrapped into the period) starts the loop that far into its cycle: at time t the
   * track shows what the unshifted loop shows at t + phase. Give each of many streaks or fireflies its own phase,
   * with the period dividing the scene's duration so the seam stays seamless.
   */
  loop(period: Seconds, options?: LoopOptions): Track<T>;
  repeat(times: number | { readonly until: Seconds }): Track<T>;
  rewind(duration: Seconds, options?: TransitionOptions): Track<T>;
  map<const U>(
    this: T extends number | Vec ? Track<T> : never,
    fn: (value: T) => U,
    options?: MapOptions,
  ): Derived<U>;
  with<const S extends ReadonlyArray<Source>>(
    this: T extends number | Vec ? Track<T> : never,
    ...others: S
  ): Together<[T, ...ValuesOf<S>]>;
  window(this: T extends number ? Track<T> : never, from: number, to: number): Derived<number>;
  timeAt(this: T extends number ? Track<T> : never, target: number): Seconds | undefined;
}

export type Anim<T> = T | Track<T> | Derived<T>;

const HEX = /^#[\da-f]{3,8}$/i;

/** Words to type, and not a hex color, which is a string as well. */
const isWords = <T>(value: T): boolean => isString(value) && !HEX.test(value);

/** The curve a step takes unless told: keystrokes come at an even pace, so words change linearly. */
const curveFor = <T>(from: T | undefined, to: T | Goal<T> | undefined): Curve =>
  isWords(from) || isWords(to) ? ease.linear : DEFAULT_EASE;

// SAFETY: a step may hold an anchor where a point track expects a point; goals.ts resolves it before any mix sees it, and readOf refuses it anywhere else.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const stored = <T>(goal: Goal<T>): T => goal as T;

class ValueTrack<T> implements Track<T> {
  readonly passage: Passage<{ readonly value: T }>;
  readonly #last: Span | undefined;

  constructor(passage: Passage<{ readonly value: T }>, last?: Span) {
    this.passage = passage;
    this.#last = last;
  }

  get span(): Span {
    if (!this.#last) {
      throw new SceneError(
        "span is the span of the last step, but this track has no step yet.",
        "Add a to() or set() first, then read its span.",
      );
    }

    return this.#last;
  }

  to(
    value: Goal<T>,
    when: When,
    { curve = curveFor(this.passage.data.initial.value, value) }: TransitionOptions = {},
  ): Track<T> {
    const next = this.passage.to({ value: stored(value) }, when, { curve });
    const last = next.data.steps.at(-1);
    if (!last) {
      throw new SceneError("A transition must append a step to its track.");
    }
    const { duration } = last;

    return new ValueTrack(next, span(when.start, duration));
  }

  set(value: Goal<T>, when: When): Track<T> {
    return new ValueTrack(this.passage.set({ value: stored(value) }, when), span(when.start, 0));
  }

  loop(period: Seconds, options?: LoopOptions): Track<T> {
    return new ValueTrack(this.passage.loop(period, options), this.#last);
  }

  repeat(times: number | { readonly until: Seconds }): Track<T> {
    return new ValueTrack(this.passage.repeat(times), this.#last);
  }

  rewind(
    duration: Seconds,
    {
      curve = curveFor(this.passage.data.initial.value, this.passage.data.initial.value),
    }: TransitionOptions = {},
  ): Track<T> {
    return new ValueTrack(this.passage.rewind(duration, { curve }), this.#last);
  }

  map<const U>(fn: (value: T) => U, options: MapOptions = {}): Derived<U> {
    return mappedTrack(this, fn, options);
  }

  with<const S extends ReadonlyArray<Source>>(...others: S): Together<[T, ...ValuesOf<S>]> {
    // SAFETY: together() validates numeric/point sources; Together retains each source's type and position.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return together([this as Track<number>, ...others]) as Together<[T, ...ValuesOf<S>]>;
  }

  window(from: number, to: number): Derived<number> {
    // SAFETY: Track<T>.window's `this` constraint restricts receivers to Track<number>.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return within(this as Track<number>, from, to);
  }

  timeAt(target: number): Seconds | undefined {
    // SAFETY: Track<T>.timeAt's `this` constraint restricts receivers to Track<number>.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return findTimeAt(this as Track<number>, target);
  }
}

/** A keyframe: the value reached at an absolute time, and the curve of the leg that arrives there. */
export type Keyframe<T> = readonly [time: Seconds, value: Goal<T>, curve?: Curve];

/** What track() gives a list that mixes numbers and points: not a track, so using it where one is wanted is a type error. */
export interface MixedKeyframes {
  readonly error: "A keyframe list holds one kind of value: all numbers or all points.";
}

const isKeyframes = <T>(
  value: T | ReadonlyArray<Keyframe<T>>,
): value is ReadonlyArray<Keyframe<T>> =>
  Array.isArray(value) && (value.length === 0 || Array.isArray(value[0]));

/**
 * Starts a track. Give it a value and chain steps: `track(0).to(1, span(0, 1))`. Or give it keyframes, `[time, value, curve?]`
 * at absolute seconds: `track([[0, 0], [0.4, -30, ease.out], [1, 0, ease.in]])`. The value can be a number, a string such as
 * a colour, or a point, and the track has the type the chained form would give it; one list holds one kind of value.
 *
 * A keyframe track starts at the first frame's value (held until the first time), then each later frame is a `.to()` that
 * begins at the previous frame's time and arrives at its own, with its own curve (the default one when left out; the first
 * frame's curve has no leg to shape and is ignored). Times must be finite and not decrease; two frames at one time are a
 * cut, a `.set()`. It is an ordinary track: chain `.loop()`, `.set()` and the rest.
 */
function makeTrack(initial: number): Track<number>;
function makeTrack(initial: string): Track<string>;
function makeTrack(initial: Vec): Track<Vec>;
function makeTrack(initial: Geometry): Track<Geometry>;
function makeTrack(frames: ReadonlyArray<Keyframe<number>>): Track<number>;
function makeTrack(frames: ReadonlyArray<Keyframe<string>>): Track<string>;
function makeTrack(frames: ReadonlyArray<Keyframe<Vec>>): Track<Vec>;
function makeTrack(frames: ReadonlyArray<Keyframe<Geometry>>): Track<Geometry>;
function makeTrack(frames: ReadonlyArray<Keyframe<number | Vec>>): MixedKeyframes;
function makeTrack<T>(frames: ReadonlyArray<Keyframe<T>>): Track<T>;
function makeTrack<T>(initial: T): Track<T>;
function makeTrack<T>(initial: T | ReadonlyArray<Keyframe<T>>): Track<T> | MixedKeyframes {
  const frames = isKeyframes(initial) ? initial : undefined;
  const [head, ...rest] = frames ?? [];

  if (frames && !head) {
    throw new SceneError(
      "track() with a list needs at least one keyframe.",
      "Write track([[0, start], [1, end]]), each frame [time, value, curve?].",
    );
  }
  // SAFETY: without frames, initial is the value itself; the guard cannot narrow a T that may be an array.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  const start = head ? stored(head[1]) : (initial as T);

  if (isAnchor(start)) {
    throw new SceneError(
      `A track starts at a value, but track(${start.label}) starts at an anchor.`,
      "Start it at a point, as in track([0, 0]), then write .to(anchor, span(…)).",
    );
  }
  let result: Track<T> = new ValueTrack(new Passage({ initial: { value: start }, steps: [] }));

  if (head) {
    checkWindow(head[0], 0, "track()", true);
  }
  let previous = head?.[0] ?? 0;

  for (const [time, value, curve] of rest) {
    if (!Number.isFinite(time) || time < previous) {
      throw new SceneError(
        `track() takes finite keyframe times that do not decrease, but ${num(time)}s comes after ${num(previous)}s.`,
        "Sort the frames by time, in seconds; two frames at one time make a cut.",
      );
    }
    result =
      time === previous
        ? result.set(value, span(time))
        : result.to(value, span(previous, time - previous), { curve });
    previous = time;
  }

  return result;
}

const trackMap: typeof through = (value, fn) => through(value, fn);

function trackWindow(
  value: Track<number> | Derived<number>,
  from: number,
  to: number,
): Derived<number>;
function trackWindow(value: Anim<number>, from: number, to: number): Anim<number>;
function trackWindow(value: Anim<number>, from: number, to: number): Anim<number> {
  return within(value, from, to);
}

export const track = Object.assign(makeTrack, {
  map: trackMap,
  window: trackWindow,
});

// Tracks must carry ValueTrack's implementation, not merely a matching public shape.
// oxlint-disable-next-line @nkzw/no-instanceof
export const isTrack = <T>(value: Anim<T>): value is Track<T> => value instanceof ValueTrack;

const isValueTrack = <T>(value: Track<T>): value is ValueTrack<T> =>
  // Preserve the nominal check before accessing the implementation's passage.
  // oxlint-disable-next-line @nkzw/no-instanceof
  value instanceof ValueTrack;

export const passageOf = <T>(value: Track<T>): Passage<{ readonly value: T }> => {
  if (!isValueTrack(value)) {
    throw new SceneError("A track is built with track() or a recipe.");
  }

  return value.passage;
};

const clockOf = (offset: Seconds, named: string | undefined): string =>
  named !== undefined
    ? `the clock "${named}"`
    : offset === 0
      ? "the scene's clock"
      : `the clock of a sequence that starts at ${num(offset)}s`;

/** Whether any step of a track goes to an anchor, which only a node's at can follow. */
export const goesToAnchor = <T>(value: Track<T>): boolean =>
  passageOf(value).data.steps.some((step) => isAnchor(step.values.value));

/** The passage of a track as a node reads it on that node's clock. Steps that go to anchors are still in it. */
export const readGoals = <T>(
  value: Track<T>,
  { clock, reads }: Timing,
  where: string,
): Passage<{ readonly value: T }> => {
  if (!isValueTrack(value)) {
    throw new SceneError("A track is built with track() or a recipe.");
  }
  const { passage } = value;
  const first = reads.get(value);

  if (passage.data.period === undefined) {
    const named = clock.named?.name;

    if (
      first &&
      (first.clock !== named ||
        (named === undefined && Math.abs(first.offset - clock.offset) > EPSILON))
    ) {
      throw new SceneError(
        `${first.where} and ${where} read the same track, but they count time on different clocks: ${clockOf(first.offset, first.clock)} and ${clockOf(clock.offset, named)}.`,
        "A track's spans mean one clock. Make a track for each clock, or put both nodes in the same sequence().",
      );
    }

    if (!first) {
      reads.set(value, {
        offset: clock.offset,
        where,
        ...(named !== undefined && { clock: named }),
      });
    }
  }

  return passage;
};

/** The passage of a track as a node reads it, where only a node's at may go to an anchor. */
export const readOf = <T>(
  value: Track<T>,
  timing: Timing,
  where: string,
): Passage<{ readonly value: T }> => {
  if (goesToAnchor(value)) {
    throw new SceneError(
      `${where} follows a track with a step that goes to an anchor, which only the at of a node can follow.`,
      "Use that track for at, or write a point track of its own here.",
    );
  }

  return readGoals(value, timing, where);
};

/** A layer of plain numbers, as enter() and exit() take them. */
export interface LayerValues {
  readonly offset?: Vec;
  readonly rotate?: number;
  readonly scale?: number | Vec;
  readonly skew?: number;
  readonly opacity?: number;
}

/** A passing effect on top of a node's own props: the props a node has, each a value or a track. */
export interface Layer {
  readonly offset?: Anim<Vec>;
  readonly rotate?: Anim<number>;
  readonly scale?: Anim<number> | Anim<Vec>;
  readonly skew?: Anim<number>;
  readonly opacity?: Anim<number>;
}

export type Layers = Layer | ReadonlyArray<Layer | false | null | undefined>;

const LAYER_KEYS = new Set(["offset", "rotate", "scale", "skew", "opacity"]);

export const layersOf = (stack: Layers | undefined, where: string): Array<Layer> => {
  const list: ReadonlyArray<Layer | false | null | undefined> = Array.isArray(stack)
    ? stack
    : [stack];

  return list.filter((entry): entry is Layer => {
    if (!entry) {
      return false;
    }

    if (Object.getPrototypeOf(entry) !== Object.prototype) {
      throw new SceneError(
        `motion on ${where} takes layers: plain objects of offset, rotate, scale, skew and opacity, each a value or a track.`,
        "Write motion: { opacity: track(0).to(1, span(1, 0.3)) }, or use enter(), exit() or wiggle().",
      );
    }
    const unknown = Object.keys(entry).find((key) => !LAYER_KEYS.has(key));

    if (unknown !== undefined) {
      throw new SceneError(
        `A motion layer holds offset, rotate, scale, skew and opacity, and ${where} gives it "${unknown}".`,
        "Keep those five keys, and move anything else onto the node.",
      );
    }

    return true;
  });
};
