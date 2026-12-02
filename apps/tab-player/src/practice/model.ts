import { Schema } from "effect";
import { SoundSettings } from "../audio/settings.ts";
import { Ramp } from "./ramp.ts";

/** A stretch of the score to loop: whole measures or single beats, 0-based, `to` included. */
export const Loop = Schema.Struct({
  unit: Schema.Literals(["measures", "beats"]),
  from: Schema.Int,
  to: Schema.Int,
});
export type Loop = typeof Loop.Type;

/** A named setup on a score: what to loop, how fast, how it sounds, and optionally a tempo ramp. */
export const Item = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  loop: Schema.NullOr(Loop),
  bpm: Schema.Finite,
  sound: SoundSettings,
  ramp: Schema.NullOr(Ramp),
  created: Schema.Finite,
});
export type Item = typeof Item.Type;

/** The times the page knows a score by: each measure's and each beat's start and end, in seconds. */
export interface Spans {
  readonly measures: ReadonlyArray<{ readonly start: number; readonly end: number }>;
  readonly beats: ReadonlyArray<{ readonly start: number; readonly end: number }>;
}

/** A loop as seconds, or undefined where the score no longer has those measures or beats. */
export const spanOf = (loop: Loop, spans: Spans): readonly [number, number] | undefined => {
  const parts = loop.unit === "measures" ? spans.measures : spans.beats;
  const first = parts[loop.from];
  const last = parts[loop.to];

  return first && last && loop.from <= loop.to ? [first.start, last.end] : undefined;
};

const EPS = 1e-3;

/** The loop a stretch of seconds is: whole measures when it lines up with them, else the beats it covers. */
export const loopOf = (span: readonly [number, number], spans: Spans): Loop | undefined => {
  const [start, end] = span;
  const firstMeasure = spans.measures.findIndex((part) => Math.abs(part.start - start) < EPS);
  const lastMeasure = spans.measures.findLastIndex((part) => Math.abs(part.end - end) < EPS);

  if (firstMeasure >= 0 && lastMeasure >= firstMeasure) {
    return { unit: "measures", from: firstMeasure, to: lastMeasure };
  }
  const from = spans.beats.findIndex((part) => part.end > start + EPS);
  const to = spans.beats.findLastIndex((part) => part.start < end - EPS);

  return from >= 0 && to >= from ? { unit: "beats", from, to } : undefined;
};

/** A loop as people say it: `m. 9–10`, `beats 5–12`. */
export const loopLabel = ({ unit, from, to }: Loop): string => {
  const range = from === to ? `${from + 1}` : `${from + 1}–${to + 1}`;

  return unit === "measures" ? `m. ${range}` : `beat${from === to ? "" : "s"} ${range}`;
};

/** A ramp as people say it: `70→100 bpm +4 / 2 passes`. */
export const rampLabel = ({ start, step, every, max }: Ramp): string =>
  `${start}→${max} bpm ${step < 0 ? "−" : "+"}${Math.abs(step)} / ${every} ${every === 1 ? "pass" : "passes"}`;

/** What an item is called when nobody named it. */
export const autoName = (loop: Loop | null): string => (loop ? loopLabel(loop) : "Whole score");
