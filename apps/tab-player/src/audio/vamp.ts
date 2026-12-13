import { Schema } from "effect";
import { readChord } from "./song.ts";
import type { PadEvent, Song } from "./song.ts";
import { nearestVoicing } from "./voicing.ts";

/** The chord being vamped on: its symbol, and the beat of the tab where that symbol is written (for the highlight). */
export const Vamp = Schema.Struct({ symbol: Schema.String, beat: Schema.Finite });
export type Vamp = typeof Vamp.Type;

/** Beats in the bar a vamp loops. */
const BEATS = 4;

/**
 * The chord in effect at beat `index` of a tab: the last symbol written at or before it, until a "-" ends it.
 * `beat` is where that symbol is written.
 */
export const chordAt = (
  beats: ReadonlyArray<{ readonly chord?: string | undefined }>,
  index: number,
): Vamp | undefined => {
  let found: Vamp | undefined;

  for (const [at, { chord }] of beats.slice(0, index + 1).entries()) {
    if (chord !== undefined) {
      found = chord === "-" ? undefined : { symbol: chord, beat: at };
    }
  }

  return found;
};

/** What a request to vamp does: the same chord again stops, another chord takes over. */
export const vampAfter = (current: Vamp | null, requested: Vamp): Vamp | null =>
  current?.symbol === requested.symbol && current.beat === requested.beat ? null : requested;

/**
 * A one-bar song of a chord, for the band to play over and the scheduler to loop: the pad, held with its tensions, and
 * the root, at `bpm`. Undefined when `symbol` names no chord.
 */
export const vampSong = (symbol: string, bpm: number): Song | undefined => {
  const chord = readChord(symbol);

  if (!chord) {
    return undefined;
  }
  const quarter = 60 / bpm;
  const length = BEATS * quarter;
  const pad: PadEvent = {
    kind: "pad",
    at: 0,
    length,
    pitches: nearestVoicing([...chord.tones, ...chord.tensions], undefined),
    soft: true,
  };

  return {
    duration: length,
    events: [pad, { kind: "bass", at: 0, length: Math.max(0.3, quarter), pitch: 36 + chord.bass }],
    // The loop always starts at the bar line, so there is no pad to carry in mid-way.
    pads: [],
    chords: [{ at: 0, end: length, chord, fresh: true }],
    grid: { quarter, measures: [{ start: 0, end: length }] },
  };
};
