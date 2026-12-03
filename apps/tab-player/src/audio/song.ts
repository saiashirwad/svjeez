import { chordNamed, soundOf, tuningPitches } from "@svjeez/tab";
import type { Chord, Note, Score, Timeline } from "@svjeez/tab";
import { nearestVoicing } from "./voicing.ts";

/** A note the tab plays. `at` and `length` are seconds on the player's clock, at the tab's own tempo. */
export interface NoteEvent {
  readonly kind: "note";
  readonly at: number;
  /** How long the string sounds before it is let go: the note's value, or until its string is played again. */
  readonly length: number;
  readonly pitch: number;
  /** 0 to 1, before the mix. */
  readonly level: number;
  /** A dead note: a muted click instead of a pitch. */
  readonly dead: boolean;
  readonly harmonic: boolean;
  /** Semitones the pitch bends up over the start of the note. */
  readonly bend: number;
  /** The pitch it slides to over the end of the note. */
  readonly slide: number | undefined;
  /** Joined to the note before it, so it isn't plucked again as hard. */
  readonly soft: boolean;
}

/** A chord's pad: its voicing, held from `at` until the chord changes, the measure turns or the chord ends. */
export interface PadEvent {
  readonly kind: "pad";
  readonly at: number;
  readonly length: number;
  readonly pitches: ReadonlyArray<number>;
  /** The chord is the one already sounding, struck again at a new measure. */
  readonly soft: boolean;
}

export interface BassEvent {
  readonly kind: "bass";
  readonly at: number;
  readonly length: number;
  readonly pitch: number;
}

export interface ClickEvent {
  readonly kind: "click";
  readonly at: number;
  readonly accent: boolean;
}

/** A comping figure: a chord stab or one note of a rolled chord, from an electric-piano or guitar-like voice. */
export interface CompEvent {
  readonly kind: "comp";
  readonly at: number;
  readonly length: number;
  readonly pitches: ReadonlyArray<number>;
  /** 0 to 1, before the mix. */
  readonly level: number;
}

export type DrumPiece = "ride" | "hat" | "kick" | "stick" | "shaker" | "swish" | "tap";

/** One hit of the kit, synthesized from noise and filtered envelopes. */
export interface DrumEvent {
  readonly kind: "drum";
  readonly at: number;
  readonly piece: DrumPiece;
  /** 0 to 1, before the mix. */
  readonly level: number;
}

export type SoundEvent = NoteEvent | PadEvent | BassEvent | ClickEvent | CompEvent | DrumEvent;

/** A chord in effect from `at` to `end`; a chord that runs across a measure line is split there. */
export interface ChordSpan {
  readonly at: number;
  readonly end: number;
  readonly chord: Chord;
  /** The chord changed here, as against the same chord carried into a new measure. */
  readonly fresh: boolean;
}

/** The tab's measures and its quarter note, in seconds at the tab's own tempo. */
export interface Grid {
  readonly quarter: number;
  readonly measures: ReadonlyArray<{ readonly start: number; readonly end: number }>;
}

/** Everything a tab sounds, by time. */
export interface Song {
  readonly duration: number;
  /** Every event, earliest first. */
  readonly events: ReadonlyArray<SoundEvent>;
  readonly pads: ReadonlyArray<PadEvent>;
  /** The chords, for the band to play over. */
  readonly chords: ReadonlyArray<ChordSpan>;
  readonly grid: Grid;
}

/** The longest a string rings on after its note, in seconds. */
const RING = 2.5;
/** Seconds between strings when a beat of three or more notes is strummed, low to high. */
const STRUM = 0.006;
/** A natural harmonic's pitch over the open string, by the fret it is touched at; other frets sound an octave up. */
const HARMONICS = new Map([
  [5, 24],
  [7, 19],
  [12, 12],
]);

interface Pluck {
  readonly at: number;
  readonly end: number;
  readonly note: Note;
  readonly pitch: number;
  readonly level: number;
  readonly soft: boolean;
  readonly slide: number | undefined;
  /** When the same string is struck next, if it is. */
  readonly next: number | undefined;
}

/** The notes the tab plays: ties join a note to the one before it, and a slide or slur softens the note it goes to. */
const plucks = (
  timeline: Timeline,
  beats: ReadonlyArray<Score["measures"][number]["beats"][number]>,
  open: ReadonlyArray<number>,
) => {
  const sounding = new Map<number, Pluck>();
  const made: Array<Pluck> = [];
  const place = (pluck: Pluck) => {
    sounding.set(pluck.note.string, pluck);
    made.push(pluck);
  };
  const replace = (before: Pluck, after: Pluck) => {
    made[made.lastIndexOf(before)] = after;
    sounding.set(after.note.string, after);
  };

  for (const [index, beat] of beats.entries()) {
    const when = timeline.beats[index];

    if (!when) {
      continue;
    }
    const chord = beat.notes.length;
    const low = beat.notes
      .map((note) => ({
        note,
        pitch: soundOf(open, note.string, note.fret) ?? open[note.string - 1] ?? 40,
      }))
      .sort((a, b) => a.pitch - b.pitch);

    for (const [turn, { note, pitch }] of low.entries()) {
      const before = sounding.get(note.string);

      if (note.tied === true && before) {
        replace(before, { ...before, end: when.end });
        continue;
      }
      if (before) {
        replace(before, {
          ...before,
          next: when.start,
          slide: before.note.to === "slide" ? pitch : undefined,
        });
      }
      place({
        at: when.start + (chord > 2 ? turn * STRUM : 0),
        end: when.end,
        note,
        pitch,
        level:
          ((note.ghost === true ? 0.22 : 0.55) / Math.sqrt(Math.max(1, chord))) *
          (before?.note.to ? 0.7 : 1),
        soft: before?.note.to !== undefined,
        slide: undefined,
        next: undefined,
      });
    }
  }

  return made;
};

/**
 * What a tab sounds: its notes from the tuning, the pad and bass of the chord in effect at each beat, and a click on
 * every quarter of every measure. Undefined when `score` and `timeline` aren't the same beats, as while an edit is still
 * being drawn.
 */
export const songOf = (
  timeline: Timeline,
  score: Score,
  tuning: ReadonlyArray<string>,
): Song | undefined => {
  const beats = score.measures.flatMap((measure) => measure.beats);

  if (beats.length !== timeline.beats.length) {
    return undefined;
  }
  const open = tuningPitches(tuning);
  const events: Array<SoundEvent> = [];

  for (const { note, at, end, pitch, level, soft, slide, next } of plucks(timeline, beats, open)) {
    const dead = note.fret === "x";
    const fretted = typeof note.fret === "number" ? note.fret : 0;
    const harmonic = note.harmonic === true && !dead;
    const sounds = harmonic
      ? (open[note.string - 1] ?? pitch) + (HARMONICS.get(fretted) ?? fretted + 12)
      : pitch;
    const ring = Math.min(RING, (next ?? end + 0.6) - at);

    events.push({
      kind: "note",
      at,
      length: Math.max(end - at, ring),
      pitch: sounds,
      level,
      dead,
      harmonic,
      bend: (note.bend ?? 0) * 2,
      slide,
      soft,
    });
  }
  const pads: Array<PadEvent> = [];
  const spans: Array<ChordSpan> = [];
  let symbol: string | undefined;
  let voicing: ReadonlyArray<number> | undefined;
  let current: PadEvent | undefined;

  for (const [index, beat] of beats.entries()) {
    const when = timeline.beats[index];
    const first = when !== undefined && when.measure !== timeline.beats[index - 1]?.measure;
    const before = symbol;
    symbol = beat.chord === "-" ? undefined : (beat.chord ?? symbol);

    if (!when) {
      continue;
    }
    const changed = symbol !== before;

    if (current && (changed || first)) {
      pads.push({ ...current, length: when.start - current.at });
      closeSpan(spans, when.start);
      current = undefined;
    }
    if (symbol === undefined || !(changed || first)) {
      continue;
    }
    const chord = readChord(symbol);

    if (!chord) {
      continue;
    }
    voicing = changed || !voicing ? nearestVoicing(chord.tones, voicing) : voicing;
    current = { kind: "pad", at: when.start, length: 0, pitches: voicing, soft: !changed };
    spans.push({ at: when.start, end: timeline.duration, chord, fresh: changed });
    events.push({
      kind: "bass",
      at: when.start,
      length: Math.max(0.3, when.end - when.start),
      pitch: 36 + chord.bass,
    });
  }
  if (current) {
    pads.push({ ...current, length: timeline.duration - current.at });
  }
  events.push(...pads);

  for (const measure of timeline.measures) {
    const quarter = 60 / timeline.bpm;

    for (let at = measure.start, count = 0; at < measure.end - quarter * 0.01; at += quarter) {
      events.push({ kind: "click", at, accent: count++ === 0 });
    }
  }

  return {
    duration: timeline.duration,
    events: events.toSorted((a, b) => a.at - b.at),
    pads,
    chords: spans,
    grid: {
      quarter: 60 / timeline.bpm,
      measures: timeline.measures.map(({ start, end }) => ({ start, end })),
    },
  };
};

/** Ends the chord span still open at `end`. */
const closeSpan = (spans: Array<ChordSpan>, end: number) => {
  const open = spans.pop();

  if (open) {
    spans.push({ ...open, end });
  }
};

/** The chord a symbol names, or nothing when it names none. */
export const readChord = (symbol: string) => {
  try {
    return chordNamed(symbol);
  } catch {
    return undefined;
  }
};

/** The events that start in `[from, to)`, earliest first. */
export const eventsIn = (song: Song, from: number, to: number): ReadonlyArray<SoundEvent> => {
  const { events } = song;
  let low = 0;
  let high = events.length;

  while (low < high) {
    const mid = (low + high) >> 1;

    if ((events[mid]?.at ?? 0) < from) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  const found: Array<SoundEvent> = [];

  for (let i = low; i < events.length && (events[i]?.at ?? 0) < to; i++) {
    const event = events[i];

    if (event) {
      found.push(event);
    }
  }

  return found;
};

/** The pad sounding at `time`, cut to what is left of it. */
export const padAt = (song: Song, time: number): PadEvent | undefined => {
  const pad = song.pads.find(
    (candidate) => candidate.at <= time && time < candidate.at + candidate.length,
  );

  return pad && { ...pad, at: time, length: pad.at + pad.length - time };
};
