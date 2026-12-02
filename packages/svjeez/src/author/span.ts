import { SceneError } from "../model/scene-error";
import type { Seconds } from "../model/time";
import { EPSILON } from "../model/time";
import { num } from "../model/format";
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

export interface PaceOptions {
  readonly gap?: Seconds;
}

export interface Span extends Interval {
  readonly end: Seconds;
  shift(dt: Seconds): Span;
  /**
   * A span inside this one, starting `offset` seconds in; a negative offset counts back from this span's end.
   * Without a `duration` it runs to this span's end.
   *
   * @example
   * t.packet.at(0.5, 1) // 0.5s into the stage, 1s long
   * t.packet.at(-0.4)   // the last 0.4s
   */
  at(offset: Seconds, duration?: Seconds): Span;
  chain<const O extends ReadonlyArray<Seconds>>(
    ...overs: O
  ): [Span, ...{ -readonly [K in keyof O]: Span }];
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

/** Seconds to the nanosecond, so spans laid end to end add up to the decimals they were written in (12.1, not 12.100000000000001). */
export const tidy = (seconds: Seconds): Seconds => Math.round(seconds * 1e9) / 1e9;

/** What error messages call a span. */
export interface Naming {
  readonly name: string;
  readonly noun: string;
}

export class Range implements Span {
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

  /** What error messages call this span: a stage names itself, a plain span is "span". */
  protected get label(): Naming {
    return { name: "span", noun: "span" };
  }

  at(offset: Seconds, duration?: Seconds): Span {
    const { name, noun } = this.label;

    if (!Number.isFinite(offset) || (duration !== undefined && !Number.isFinite(duration))) {
      throw new SceneError(
        `${name}.at() needs finite seconds, got ${offset}${duration === undefined ? "" : ` and ${duration}`}.`,
      );
    }
    const start = tidy(offset < 0 ? this.end + offset : this.start + offset);

    if (start < this.start - EPSILON || start > this.end + EPSILON) {
      throw new SceneError(
        `${name}.at(${offset}) starts outside the ${noun}, which lasts ${num(this.duration)}s (${num(this.start)}s to ${num(this.end)}s).`,
        `Use an offset from -duration to duration: positive counts from the ${noun}'s start, negative from its end.`,
      );
    }

    return build(start, duration ?? tidy(this.end - start), "at()");
  }

  chain<const O extends ReadonlyArray<Seconds>>(
    ...overs: O
  ): [Span, ...{ -readonly [K in keyof O]: Span }] {
    const out: Array<Span> = [this];
    let previous: Span = this;

    for (const duration of overs) {
      previous = build(previous.end, duration, "chain()");
      out.push(previous);
    }

    // SAFETY: out holds this span and one per entry of overs, in order, which is the tuple the signature names.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return out as [Span, ...{ -readonly [K in keyof O]: Span }];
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
