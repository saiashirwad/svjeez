import { SceneError } from "../model/scene-error";
import type { Seconds } from "../model/time";
import { isSpring } from "./spring";
import type { Curve } from "./spring";

export interface Interval {
  readonly start: Seconds;
  readonly duration: Seconds;
}

interface OpenInterval {
  readonly start: Seconds;
  readonly duration?: undefined;
}

export type When = Interval | OpenInterval;

/** Resolve transition timing; only a spring can supply an omitted duration. */
export const transitionInterval = (when: When, curve: Curve, what: string): Interval => {
  if (!isWhen(when)) {
    throw new SceneError(`${what} takes a span. Write span(start, duration).`);
  }
  const duration = when.duration ?? (isSpring(curve) ? curve.settle : undefined);

  if (duration === undefined) {
    throw new SceneError(
      `${what} with an open span needs a spring. Pass span(start, duration) for another curve.`,
    );
  }
  checkWindow(when.start, duration, what);

  return { start: when.start, duration };
};

export const isWhen = (when: When | Seconds | null | undefined): when is When =>
  typeof when === "object" && when !== null && Number.isFinite(when.start);

type Spans<N extends number, Done extends Array<Span> = []> = number extends N
  ? Array<Span>
  : Done["length"] extends N
    ? Done
    : Spans<N, [...Done, Span]>;

export interface PaceOptions {
  readonly gap?: Seconds;
}

export interface Span extends Interval {
  readonly end: Seconds;
  shift(dt: Seconds): Span;
  next(duration: Seconds, gap?: Seconds): Span;
  chain<const O extends ReadonlyArray<Seconds>>(
    ...overs: O
  ): [Span, ...{ -readonly [K in keyof O]: Span }];
  cascade<const N extends number>(count: N, step: Seconds): Spans<N>;
  /** Fits `count` spans of length `itemOver` evenly inside this span (first starts at `start`, last ends at `end`). */
  distribute(count: number, itemOver: Seconds): Array<Span>;
  /** Splits this span proportionally across `weights` (e.g. stroke lengths), with an optional `gap` between consecutive spans. */
  pace(weights: ReadonlyArray<number>, options?: PaceOptions): Array<Span>;
}

export interface OpenSpan extends OpenInterval {
  readonly end: number;
  shift(dt: Seconds): OpenSpan;
}

const finite = (value: number, what: string): void => {
  if (!Number.isFinite(value)) {
    throw new SceneError(`${what} needs a finite number of seconds, got ${value}.`);
  }
};

class Range implements Span {
  constructor(
    readonly start: Seconds,
    readonly duration: Seconds,
  ) {}

  get end(): Seconds {
    return this.start + this.duration;
  }

  shift(dt: Seconds): Range {
    finite(dt, "shift()");

    return build(this.start + dt, this.duration, "shift()");
  }

  next(duration: Seconds, gap: Seconds = 0): Range {
    finite(gap, "next()");

    return build(this.end + gap, duration, "next()");
  }

  chain<const O extends ReadonlyArray<Seconds>>(
    ...overs: O
  ): [Span, ...{ -readonly [K in keyof O]: Span }] {
    const out: Array<Span> = [this];
    let previous: Span = this;

    for (const duration of overs) {
      previous = previous.next(duration);
      out.push(previous);
    }

    // SAFETY: out holds this span and one per entry of overs, in order, which is the tuple the signature names.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return out as [Span, ...{ -readonly [K in keyof O]: Span }];
  }

  cascade<const N extends number>(count: N, step: Seconds): Spans<N> {
    if (!Number.isInteger(count) || count < 0 || !Number.isFinite(step)) {
      throw new SceneError(
        `cascade() needs a whole count of 0 or more and a finite step, got count ${count} and step ${step}.`,
      );
    }

    // SAFETY: the array holds count spans, which is the tuple Spans<N> names for a literal count.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return Array.from({ length: count }, (_, i) =>
      build(this.start + i * step, this.duration, "cascade()"),
    ) as Spans<N>;
  }

  distribute(count: number, itemOver: Seconds): Array<Span> {
    if (!Number.isInteger(count) || count < 0) {
      throw new SceneError(`distribute() needs a whole count of 0 or more, got ${count}.`);
    }

    if (!(itemOver >= 0 && Number.isFinite(itemOver))) {
      throw new SceneError(
        `distribute() needs a finite item duration of 0 or more, got ${itemOver}.`,
      );
    }

    if (itemOver > this.duration + 1e-9) {
      throw new SceneError(
        `distribute() item duration (${itemOver}s) is longer than this span (${this.duration}s).`,
      );
    }

    if (count === 0) {
      return [];
    }

    if (count === 1) {
      return [build(this.start, itemOver, "distribute()")];
    }

    const step = (this.duration - itemOver) / (count - 1);

    return Array.from({ length: count }, (_, i) =>
      build(this.start + i * step, itemOver, "distribute()"),
    );
  }

  pace(weights: ReadonlyArray<number>, { gap = 0 }: PaceOptions = {}): Array<Span> {
    if (!(gap >= 0 && Number.isFinite(gap))) {
      throw new SceneError(`pace() needs a finite gap of 0 or more, got ${gap}.`);
    }

    for (const weight of weights) {
      if (!(weight >= 0 && Number.isFinite(weight))) {
        throw new SceneError(`pace() needs finite weights of 0 or more, got ${weight}.`);
      }
    }

    if (weights.length === 0) {
      return [];
    }

    const totalGap = gap * (weights.length - 1);

    if (totalGap > this.duration + 1e-9) {
      throw new SceneError(
        `pace() gaps (${totalGap}s) exceed this span's duration (${this.duration}s).`,
      );
    }

    const available = Math.max(0, this.duration - totalGap);
    const total = weights.reduce((sum, w) => sum + w, 0);
    let at = this.start;

    return weights.map((weight, i) => {
      const share = total > 0 ? available * (weight / total) : available / weights.length;
      const piece = build(at, share, "pace()");

      at += share + (i + 1 < weights.length ? gap : 0);

      return piece;
    });
  }
}

class Tail implements OpenSpan {
  readonly duration = undefined;
  readonly end = Infinity;

  constructor(readonly start: Seconds) {}

  shift(dt: Seconds): Tail {
    finite(dt, "shift()");

    return build(this.start + dt, undefined, "shift()");
  }
}

function build(start: Seconds, duration: Seconds, what: string): Range;
function build(start: Seconds, duration: undefined, what: string): Tail;
function build(start: Seconds, duration: Seconds | undefined, what: string): Range | Tail {
  if (duration === undefined) {
    checkWindow(start, 1, what);

    return new Tail(start);
  }

  checkWindow(start, duration, what, true);

  return new Range(start, duration);
}

export const checkWindow = (
  start: Seconds,
  duration: Seconds,
  what: string,
  empty = false,
): void => {
  if (!Number.isFinite(start) || start < 0) {
    throw new SceneError(`${what} needs a start of 0 or later, got ${start}.`);
  }

  if (!Number.isFinite(duration) || (empty ? duration < 0 : duration <= 0)) {
    throw new SceneError(
      empty
        ? `${what} needs a length of 0 or more, got ${duration}.`
        : `${what} needs a positive duration, got ${duration}.`,
    );
  }
};

export function span(start: Seconds, duration: Seconds): Span;
export function span(start: Seconds): OpenSpan;
export function span(start: Seconds, duration?: Seconds): Span | OpenSpan {
  return duration === undefined
    ? build(start, undefined, "span()")
    : build(start, duration, "span()");
}
