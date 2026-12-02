import { SceneError } from "../model/scene-error";
import type { Seconds } from "../model/time";
import { EPSILON } from "../model/time";
import { num } from "../model/format";
import { Range, span } from "./span";
import type { Span } from "./span";
import { track } from "./track";
import type { Track } from "./track";

/** What `timeline()` lays out: stage names in order, each a duration in seconds or a nested plan of sub-stages. */
export interface Plan {
  readonly [name: string]: Seconds | Plan;
}

export interface TimelineOptions {
  /** Idle seconds between one stage and the next, at every level. Default 0. Negative overlaps them, as a crossfade wants. */
  readonly gap?: Seconds;
}

/** Seconds to the nanosecond, so stages laid end to end add up to the decimals they were written in (12.1, not 12.100000000000001). */
const tidy = (seconds: Seconds): Seconds => Math.round(seconds * 1e9) / 1e9;

/** A named stretch of a timeline. It is a `Span`, so it works anywhere a span does. */
export class Stage extends Range {
  constructor(
    /** Its name in the timeline; a sub-stage's is dotted with its parents', as in `handle.zoom`. */
    readonly name: string,
    start: Seconds,
    duration: Seconds,
  ) {
    super(start, duration);
  }

  override get end(): Seconds {
    return tidy(this.start + this.duration);
  }

  /**
   * A span inside this stage, starting `offset` seconds in; a negative offset counts back from the stage's end.
   * Without a `duration` it runs to the stage's end.
   *
   * @example
   * t.packet.at(0.5, 1) // 0.5s into the stage, 1s long
   * t.packet.at(-0.4)   // the last 0.4s
   */
  at(offset: Seconds, duration?: Seconds): Span {
    if (!Number.isFinite(offset) || (duration !== undefined && !Number.isFinite(duration))) {
      throw new SceneError(
        `${this.name}.at() needs finite seconds, got ${offset}${duration === undefined ? "" : ` and ${duration}`}.`,
      );
    }
    const start = tidy(offset < 0 ? this.end + offset : this.start + offset);

    if (start < this.start - EPSILON || start > this.end + EPSILON) {
      throw new SceneError(
        `${this.name}.at(${offset}) starts outside the stage, which lasts ${num(this.duration)}s (${num(this.start)}s to ${num(this.end)}s).`,
        "Use an offset from -duration to duration: positive counts from the stage's start, negative from its end.",
      );
    }

    return span(start, duration ?? tidy(this.end - start));
  }
}

/** The timeline's names for its stages, so no stage name may shadow what a timeline or a stage already has. */
const RESERVED: ReadonlySet<string> = new Set([
  "end",
  "from",
  "name",
  "start",
  "duration",
  "at",
  "shift",
  "chain",
  "distribute",
  "pace",
]);

const STAGES = Symbol("svjeez.stages");

/** The stages of a timeline, outer ones before the sub-stages inside them. */
export type Timeline<P extends Plan> = {
  readonly [K in keyof P]: P[K] extends Plan ? Stage & Timeline<P[K]> : Stage;
} & {
  /** Where the last stage ends: the length of the whole timeline, in seconds. */
  readonly end: Seconds;
  /** The span from the start of `first` to the end of `last`. */
  from(first: Span, last: Span): Span;
};

interface Staged {
  readonly [STAGES]: ReadonlyArray<Stage>;
}

/** The stages a timeline named, flattened, or undefined for something that is not a timeline. */
export const stagesOf = (value: unknown): ReadonlyArray<Stage> | undefined =>
  typeof value === "object" && value !== null && STAGES in value
    ? // SAFETY: only timeline() puts the STAGES key on an object, and it puts a list of stages there.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      (value as Staged)[STAGES]
    : undefined;

// SAFETY: a stage is a Stage, which this checks by its class.
// oxlint-disable-next-line @nkzw/no-instanceof
export const isStage = (value: unknown): value is Stage => value instanceof Stage;

const from = (first: Span, last: Span): Span => {
  if (!(last.end >= first.start)) {
    throw new SceneError(
      `from() runs from the start of the first span (${num(first.start)}s) to the end of the second (${num(last.end)}s), which is before it.`,
      "Pass the earlier stage first, as in t.from(t.type, t.done).",
    );
  }

  return span(first.start, last.end - first.start);
};

/** Where the stage after `stage` starts: `gap` after it ends, which a negative gap may pull back into it but not before it. */
const checkedNext = (stage: Stage, gap: Seconds): Seconds => {
  const next = tidy(stage.end + gap);

  if (next < stage.start) {
    throw new SceneError(
      `timeline() has a gap of ${num(gap)}s, which starts the stage after "${stage.name}" at ${num(next)}s, before "${stage.name}" starts at ${num(stage.start)}s.`,
      "Use a gap no more negative than the shortest stage is long.",
    );
  }

  return next;
};

interface Laid {
  readonly members: Record<string, Stage>;
  readonly end: Seconds;
}

const lay = (plan: Plan, begin: Seconds, gap: Seconds, parent: string, all: Array<Stage>): Laid => {
  const members: Record<string, Stage> = {};
  let at = begin;
  let last = begin;
  const names = Object.keys(plan);

  if (names.length === 0) {
    throw new SceneError(
      `timeline() needs at least one stage${parent ? ` inside "${parent}"` : ""}.`,
      "Name each stage with its duration, as in timeline({ type: 2.6, build: 3 }).",
    );
  }

  for (const name of names) {
    const path = parent ? `${parent}.${name}` : name;
    const value = plan[name];

    if (!/^[A-Za-z_$][\w$]*$/.test(name) || RESERVED.has(name)) {
      throw new SceneError(
        `timeline() can't name a stage "${path}": a name is a plain identifier that is none of ${[...RESERVED].join(", ")}.`,
        "Rename it, as in timeline({ build: 3 }) for t.build.",
      );
    }

    if (typeof value === "number") {
      if (!(value > 0 && value < Infinity)) {
        throw new SceneError(
          `timeline() needs the stage "${path}" to last a positive number of seconds, got ${value}.`,
          "Give each stage its duration in seconds, as in timeline({ type: 2.6 }).",
        );
      }
      const stage = new Stage(path, at, value);
      all.push(stage);
      members[name] = stage;
      at = checkedNext(stage, gap);
      last = stage.end;
    } else if (typeof value === "object" && value !== null) {
      const index = all.length;
      all.push(new Stage(path, at, 1));
      const inner = lay(value, at, gap, path, all);
      const stage = new Stage(path, at, tidy(inner.end - at));
      all[index] = stage;
      members[name] = Object.assign(stage, inner.members, { from });
      at = checkedNext(stage, gap);
      last = inner.end;
    } else {
      throw new SceneError(
        `timeline() needs the stage "${path}" to be a duration in seconds or an object of sub-stages, got ${String(value)}.`,
      );
    }
  }

  return { members, end: last };
};

/**
 * Names the stages of a scene once, in order, so every time in it comes from here: retime a stage or add one and
 * everything after it moves. A stage is a `Span`, so `track.to(v, t.packet)`, `enter(t.packet)` and `typed(..., t.type)`
 * take it as it is. Pass the timeline to `scene({ timeline })` for the loop length, and the CLI's `--times` takes its stage names.
 *
 * A stage given an object of durations holds sub-stages, laid out inside it.
 *
 * @example
 * const t = timeline({ type: 2.6, build: 3, done: 3 }, { gap: 0.4 });
 * t.build.start       // 3
 * t.build.at(0.5, 1)  // a span 0.5s into the stage, 1s long
 * t.end               // 12.4
 * const h = timeline({ intro: 1, handle: { zoom: 1, panel: 2 } }); // h.handle.zoom
 */
export const timeline = <const P extends Plan>(
  plan: P,
  { gap = 0 }: TimelineOptions = {},
): Timeline<P> => {
  if (!Number.isFinite(gap)) {
    throw new SceneError(
      `timeline() needs a finite gap in seconds, got ${gap}.`,
      "Pass { gap } as idle time between stages, as in timeline({ ... }, { gap: 0.4 }).",
    );
  }
  const all: Array<Stage> = [];
  const { members, end } = lay(plan, 0, gap, "", all);

  // SAFETY: members holds a Stage for each name in the plan, with the sub-stages of a nested one on it, which is what Timeline<P> names.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return Object.defineProperty({ ...members, end, from }, STAGES, { value: all }) as Timeline<P>;
};

export interface ShownOptions {
  /** Seconds to fade in and out, inside the span (at most half of it). Default 0.3. */
  readonly fade?: Seconds;
}

/**
 * An opacity track that is 0 outside the spans, fades to 1 as each starts and back to 0 as each ends (the fades lie
 * inside the span). Pass a stage, or a list of disjoint spans for a node that is shown in several stages.
 *
 * @example
 * shape({ opacity: shown(t.build) })
 * group({ opacity: shown([t.type, t.done], { fade: 0.2 }) }, [...])
 */
export const shown = (
  when: Span | ReadonlyArray<Span>,
  { fade = 0.3 }: ShownOptions = {},
): Track<number> => {
  if (!(Number.isFinite(fade) && fade >= 0)) {
    throw new SceneError(`shown() needs a fade of 0 or more seconds, got ${fade}.`);
  }
  const spans = ("start" in when ? [when] : [...when]).toSorted((a, b) => a.start - b.start);

  if (spans.length === 0) {
    throw new SceneError(
      "shown() needs at least one span.",
      "Pass a stage, as in shown(t.build), or a list of them.",
    );
  }

  let out = track(0);
  let free = 0;

  for (const each of spans) {
    if (!(each.duration > 0)) {
      throw new SceneError(
        `shown() needs spans that last longer than 0s, got ${num(each.duration)}s.`,
      );
    }

    if (each.start < free - EPSILON) {
      throw new SceneError(
        `shown() needs disjoint spans, but one starts at ${num(each.start)}s, before the one before it ends at ${num(free)}s.`,
        "Pass spans that don't overlap, or merge them with t.from(first, last).",
      );
    }
    const edge = Math.min(fade, each.duration / 2);

    out =
      edge === 0
        ? out.set(1, span(each.start)).set(0, span(each.end))
        : out.to(1, span(each.start, edge)).to(0, span(each.end - edge, edge));
    free = each.end;
  }

  return out;
};
