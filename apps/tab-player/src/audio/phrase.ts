import { Schema } from "effect";
import type { NoteEvent, Song } from "./song.ts";

/** What to hear: steps of one or more pitches (MIDI), each struck `at` quarter notes from the start. */
export const Phrase = Schema.Array(
  Schema.Struct({ at: Schema.Finite, pitches: Schema.Array(Schema.Int) }),
);
export type Phrase = typeof Phrase.Type;

/** Seconds between the strings of a step of three or more notes, low to high. */
const STRUM = 0.025;
/** How long the last step rings, in quarter notes. */
const TAIL = 3;

/** A phrase as a song of plucked notes at `bpm`, each held until the next step; undefined for an empty one. */
export const phraseSong = (phrase: Phrase, bpm: number): Song | undefined => {
  const quarter = 60 / bpm;
  const last = phrase.at(-1);

  if (!last) {
    return undefined;
  }
  const events = phrase.flatMap(({ at, pitches }, step): ReadonlyArray<NoteEvent> => {
    const next = phrase[step + 1]?.at ?? at + TAIL;

    return pitches
      .toSorted((a, b) => a - b)
      .map((pitch, turn) => ({
        kind: "note",
        at: at * quarter + (pitches.length > 2 ? turn * STRUM : 0),
        length: (next - at) * quarter,
        pitch,
        level: 0.55 / Math.sqrt(pitches.length),
        dead: false,
        harmonic: false,
        bend: 0,
        slide: undefined,
        soft: false,
      }));
  });
  const duration = (last.at + TAIL) * quarter;

  return {
    duration,
    events: events.toSorted((a, b) => a.at - b.at),
    pads: [],
    chords: [],
    grid: { quarter, measures: [{ start: 0, end: duration }] },
  };
};
