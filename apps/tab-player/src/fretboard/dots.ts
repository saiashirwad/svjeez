import {
  chordNamed,
  classOf,
  DEGREES,
  keyNamed,
  nameOf,
  SCALE_DEGREES,
  soundOf,
  tuningPitches,
} from "@svjeez/tab";
import type { Chord, Key, Note, Score } from "@svjeez/tab";
import { Schema } from "effect";

/** What the neck shows besides the beat's own notes. */
export const Mode = Schema.Literals(["off", "notes", "chord", "scale"]);
export type Mode = typeof Mode.Type;

export const MODES: ReadonlyArray<{ readonly mode: Mode; readonly label: string }> = [
  { mode: "notes", label: "Notes" },
  { mode: "chord", label: "Chord tones" },
  { mode: "scale", label: "Scale" },
  { mode: "off", label: "Off" },
];

/** The neck's frets, open string to here. */
export const FRETS = 15;

export interface Dot {
  /** 1 is the highest string, as in the tab. */
  readonly string: number;
  readonly fret: number;
  /** A degree ("R", "b7") over the chord or scale, else the note's name. */
  readonly label: string;
  /** `beat`: a note the beat plays. `tone`: a chord tone. `scale`: another note of the scale. */
  readonly kind: "beat" | "tone" | "scale";
  /** The chord's or scale's root. */
  readonly root: boolean;
}

/** Semitones over the root, by chord quality: the scale a chord of that quality is usually played over. */
interface ScaleShape {
  readonly name: string;
  readonly steps: ReadonlyArray<number>;
}

const MAJOR = { name: "major", steps: [0, 2, 4, 5, 7, 9, 11] };
const MINOR = { name: "minor", steps: [0, 2, 3, 5, 7, 8, 10] };
const MIXOLYDIAN = { name: "mixolydian", steps: [0, 2, 4, 5, 7, 9, 10] };
const DORIAN = { name: "dorian", steps: [0, 2, 3, 5, 7, 9, 10] };

/** The scale a chord is usually played over, by the chord qualities it fits. */
const SCALES: ReadonlyArray<readonly [qualities: ReadonlyArray<string>, scale: ScaleShape]> = [
  [["", "maj7", "6", "add9"], MAJOR],
  [["7", "sus4", "sus2", "5"], MIXOLYDIAN],
  [["m", "m7", "m6"], DORIAN],
  [["m7b5"], { name: "locrian", steps: [0, 1, 3, 5, 6, 8, 10] }],
  [["dim", "dim7"], { name: "diminished", steps: [0, 2, 3, 5, 6, 8, 9, 11] }],
  [["mMaj7"], { name: "melodic minor", steps: [0, 2, 3, 5, 7, 9, 11] }],
  [["aug"], { name: "whole tone", steps: [0, 2, 4, 6, 8, 10] }],
];

/** The scale in effect: the key's when there is one, else the one the chord's quality asks for. */
export const scaleOf = (
  chord: Chord | undefined,
  key: Key | undefined,
):
  | {
      readonly name: string;
      readonly root: number;
      readonly pitchClasses: ReadonlyArray<number>;
      readonly names: ReadonlyArray<string>;
    }
  | undefined => {
  const root = key?.tonic ?? chord?.root;
  const shape = key
    ? key.minor
      ? MINOR
      : MAJOR
    : chord && (SCALES.find(([qualities]) => qualities.includes(chord.quality))?.[1] ?? MAJOR);

  if (root === undefined || !shape) {
    return undefined;
  }

  return {
    name: shape.name,
    root,
    pitchClasses: shape.steps.map((step) => classOf(root + step)),
    names: shape.steps.map((step) => (key ? SCALE_DEGREES : DEGREES)[step] ?? "R"),
  };
};

const pitchName = (pitch: number) => nameOf(pitch, { octave: false });

/** What `name` makes of a marker's text, or nothing when it doesn't read. */
const read = <T>(text: string | undefined, name: (text: string) => T): T | undefined => {
  try {
    return text === undefined ? undefined : name(text);
  } catch {
    return undefined;
  }
};

/**
 * The chord and key in effect at a beat, counted across the score from 0: the last markers up to and including the
 * beat's own. A symbol that doesn't read is none.
 */
export const harmonyOf = (score: Score, index: number) => {
  let chord: string | undefined;
  let key: string | undefined;
  let at = 0;

  for (const { beats } of score.measures) {
    for (const beat of beats) {
      if (at++ > index) {
        break;
      }
      chord = beat.chord === "-" ? undefined : (beat.chord ?? chord);
      key = beat.key ?? key;
    }
  }
  return { chord: read(chord, chordNamed), key: read(key, keyNamed) };
};

/**
 * The dots on the neck: the beat's notes always (filled), and by `mode` the chord's tones or the scale across every
 * string, labelled by degree. Strings run highest first, as the tuning does; frets 0 to `frets`.
 */
export const dots = ({
  tuning,
  notes,
  chord,
  key,
  mode,
  frets = FRETS,
}: {
  readonly tuning: ReadonlyArray<string>;
  readonly notes: ReadonlyArray<Note>;
  readonly chord: Chord | undefined;
  readonly key: Key | undefined;
  readonly mode: Mode;
  readonly frets?: number;
}): ReadonlyArray<Dot> => {
  if (mode === "off") {
    return [];
  }
  const open = tuningPitches(tuning);
  const scale = mode === "scale" ? scaleOf(chord, key) : undefined;
  const result: Array<Dot> = [];

  if (mode !== "notes") {
    // Every position, under the beat's notes; the chord's tones are stronger than the rest of the scale.
    const pitchClasses = scale?.pitchClasses ?? chord?.tones ?? [];

    open.forEach((base, index) => {
      for (let fret = 0; fret <= frets; fret++) {
        const pc = classOf(base + fret);
        const at = pitchClasses.indexOf(pc);

        if (at < 0) {
          continue;
        }
        const tone = chord?.tones.includes(pc) === true;
        const root = pc === (scale?.root ?? chord?.root);

        result.push({
          string: index + 1,
          fret,
          label: scale
            ? (scale.names[at] ?? pitchName(pc))
            : (DEGREES[classOf(pc - (chord?.root ?? 0))] ?? pitchName(pc)),
          kind: tone ? "tone" : "scale",
          root,
        });
      }
    });
  }

  for (const note of notes) {
    const pitch = soundOf(open, note.string, note.fret);

    if (pitch === undefined || note.fret === "x" || note.fret > frets) {
      continue;
    }
    const at = result.findIndex((dot) => dot.string === note.string && dot.fret === note.fret);
    const label = chord
      ? (DEGREES[classOf(pitch - chord.root)] ?? pitchName(pitch))
      : pitchName(pitch);
    const dot: Dot = {
      string: note.string,
      fret: note.fret,
      label,
      kind: "beat",
      root: classOf(pitch) === chord?.root,
    };

    if (at < 0) {
      result.push(dot);
    } else {
      result[at] = { ...dot, label: result[at]?.label ?? label };
    }
  }

  return result;
};
