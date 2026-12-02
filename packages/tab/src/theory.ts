import { SceneError } from "svjeez/render";

/** A pitch as a MIDI note number: 60 is middle C, 64 the high E string. */
export type Pitch = number;

const LETTERS = new Map([
  ["C", 0],
  ["D", 2],
  ["E", 4],
  ["F", 5],
  ["G", 7],
  ["A", 9],
  ["B", 11],
]);
const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
const NAME = /^([A-Ga-g])([#b]?)(-?\d+)?$/;

/** The pitch class of a pitch, 0 (C) to 11 (B). */
export const classOf = (pitch: Pitch): number => ((pitch % 12) + 12) % 12;

/** A pitch's name, such as "A3", or "Bb3" with `flats`. */
export const nameOf = (pitch: Pitch, { flats = false, octave = true } = {}): string => {
  const name = (flats ? FLATS : SHARPS)[classOf(pitch)] ?? "C";

  return octave ? `${name}${Math.floor(pitch / 12) - 1}` : name;
};

/** Reads a note name such as "E", "Bb2" or "f#4": its pitch class, and its octave when written. */
/** A note name read: its pitch class, and its octave when written. */
interface NoteName {
  readonly pc: number;
  readonly octave: number | undefined;
}

const readName = (text: string): NoteName => {
  const match = NAME.exec(text.trim());

  if (!match) {
    throw new SceneError(
      `"${text}" is not a note name.`,
      'Write a letter, then # or b, then an octave if you like: "E", "Bb2".',
    );
  }
  const [, letter = "C", accidental, octave] = match;
  const pc =
    (LETTERS.get(letter.toUpperCase()) ?? 0) +
    (accidental === "#" ? 1 : accidental === "b" ? -1 : 0);

  return { pc: classOf(pc), octave: octave === undefined ? undefined : Number(octave) };
};

/** A note name's pitch; one written without an octave sits in octave 4. */
export const pitchOf = (text: string): Pitch => {
  const { pc, octave = 4 } = readName(text);

  return (octave + 1) * 12 + pc;
};

/**
 * Open-string pitches for a tuning, highest string first. Strings named with an octave keep it. Without one, the
 * highest string sits nearest the guitar's high E (E4), and each lower string takes the closest pitch below the one
 * above it, so "E B G D A E" is standard tuning and "D A G D A D" is DADGAD. Name octaves for anything else, such as a
 * bass: "G2 D2 A1 E1".
 */
export const tuningPitches = (tuning: ReadonlyArray<string>): ReadonlyArray<Pitch> => {
  const pitches: Array<Pitch> = [];

  for (const name of tuning) {
    const { pc, octave } = readName(name);
    const above = pitches.at(-1);

    if (octave !== undefined) {
      pitches.push((octave + 1) * 12 + pc);
    } else if (above === undefined) {
      // The pitch class nearest E4: from five semitones under it to six over.
      pitches.push(64 + classOf(pc + 1) - 5);
    } else {
      pitches.push(above - (classOf(above - pc) || 12));
    }
  }

  return pitches;
};

/** The pitch a fretted note sounds, or nothing for a dead note. */
export const soundOf = (
  open: ReadonlyArray<Pitch>,
  string: number,
  fret: number | "x",
): Pitch | undefined => {
  const base = open[string - 1];

  return fret === "x" || base === undefined ? undefined : base + fret;
};

/** Interval names by semitones above a root. */
export const DEGREES = ["R", "b2", "2", "b3", "3", "4", "b5", "5", "b6", "6", "b7", "7"] as const;

export type Degree = (typeof DEGREES)[number];

/** The degree of a pitch over a root pitch class. */
export const degreeOf = (pitch: Pitch, root: number): Degree =>
  DEGREES[classOf(pitch - root)] ?? "R";

/** Chord shapes by the intervals over their root, most specific first so a 7th chord wins over its triad. */
const SHAPES: ReadonlyArray<readonly [suffix: string, intervals: ReadonlyArray<number>]> = [
  ["maj7", [0, 4, 7, 11]],
  ["7", [0, 4, 7, 10]],
  ["m7", [0, 3, 7, 10]],
  ["m7b5", [0, 3, 6, 10]],
  ["dim7", [0, 3, 6, 9]],
  ["mMaj7", [0, 3, 7, 11]],
  ["6", [0, 4, 7, 9]],
  ["m6", [0, 3, 7, 9]],
  ["add9", [0, 2, 4, 7]],
  ["7sus4", [0, 5, 7, 10]],
  ["", [0, 4, 7]],
  ["m", [0, 3, 7]],
  ["dim", [0, 3, 6]],
  ["aug", [0, 4, 8]],
  ["sus4", [0, 5, 7]],
  ["sus2", [0, 2, 7]],
  ["7", [0, 4, 10]],
  ["m7", [0, 3, 10]],
  ["maj7", [0, 4, 11]],
  ["5", [0, 7]],
];

export interface Chord {
  /** The root's pitch class. */
  readonly root: number;
  /** Its symbol, such as "Am7" or "G/B". */
  readonly name: string;
  /** The shape's suffix: "" for major, "m", "7", "sus4" and so on. */
  readonly quality: string;
  /** The lowest pitch's class, which differs from the root in an inversion. */
  readonly bass: number;
  /** Its pitch classes. */
  readonly tones: ReadonlyArray<number>;
  /** The pitch classes its symbol adds over the shape: the 9 and #11 of "Dmaj9#11". */
  readonly tensions: ReadonlyArray<number>;
}

/**
 * Names the chord a set of pitches spells, or nothing when they spell none of the common shapes: the notes' pitch
 * classes must be exactly a shape's. Among roots that fit, the bass note wins, then the shape listed first.
 */
export const chordOf = (
  pitches: ReadonlyArray<Pitch>,
  { flats = false } = {},
): Chord | undefined => {
  if (pitches.length < 2) {
    return undefined;
  }
  const classes = new Set(pitches.map(classOf));
  const bass = classOf(Math.min(...pitches));
  const roots = [bass, ...[...classes].filter((pc) => pc !== bass)];

  for (const [quality, intervals] of SHAPES) {
    for (const root of roots) {
      const shape = new Set(intervals.map((i) => classOf(root + i)));

      if (shape.size === classes.size && [...classes].every((pc) => shape.has(pc))) {
        const name = `${nameOf(root, { flats, octave: false })}${quality}`;

        return {
          root,
          quality,
          bass,
          tones: [...shape],
          tensions: [],
          name: bass === root ? name : `${name}/${nameOf(bass, { flats, octave: false })}`,
        };
      }
    }
  }

  return undefined;
};

const SYMBOL = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/;

/** Extended qualities: the shape they build on and the tensions they add, in semitones over the root. */
const EXTENDED: ReadonlyArray<
  readonly [suffix: string, shape: string, tensions: ReadonlyArray<number>]
> = [
  ["maj13", "maj7", [14, 21]],
  ["maj9", "maj7", [14]],
  ["m13", "m7", [14, 21]],
  ["m11", "m7", [14, 17]],
  ["m9", "m7", [14]],
  ["13", "7", [14, 21]],
  ["11", "7sus4", [14]],
  ["9", "7", [14]],
  ["7alt", "7", [13, 15, 18, 20]],
];

/** Tensions written after a quality, as in "7#9b13" or "maj7(#11)". */
const TENSION = /\(|\)|,|(b9|#9|9|#11|11|b13|13|b5|#5)/gy;
const TENSIONS = new Map<string, number>([
  ["b9", 13],
  ["9", 14],
  ["#9", 15],
  ["11", 17],
  ["#11", 18],
  ["b13", 20],
  ["13", 21],
  ["b5", 6],
  ["#5", 8],
]);

/**
 * Reads a chord symbol such as "Am7", "F#m7b5", "Bbmaj7#11", "Bm11", "A7#9b13" or "C/E". The quality after the root
 * is one of the shapes `chordOf` names ("", "m", "7", "maj7", "m7", "m7b5", "dim", "dim7", "aug", "sus2", "sus4",
 * "7sus4", "6", "m6", "add9", "mMaj7", "5"; "M" and "min" are read as "" and "m"), or an extended one ("maj9", "maj13",
 * "m9", "m11", "m13", "9", "11", "13", "7alt"), then any tensions: b9 9 #9 11 #11 b13 13 b5 #5. `quality` is the
 * shape and `tensions` what the rest adds.
 */
export const chordNamed = (symbol: string): Chord => {
  const match = SYMBOL.exec(symbol.trim());
  const written = { M: "", min: "m", maj: "", alt: "7alt" }[match?.[2] ?? ""] ?? match?.[2] ?? "";
  // The longest quality the symbol starts with; tensions must make up the rest.
  const base = [...SHAPES.map(([suffix]) => [suffix, suffix, []] as const), ...EXTENDED]
    .filter(([suffix]) => written.startsWith(suffix))
    .toSorted((a, b) => b[0].length - a[0].length)[0];
  const added = [...(base?.[2] ?? [])];
  let read = base?.[0].length ?? 0;
  TENSION.lastIndex = read;

  for (let token = TENSION.exec(written); token; token = TENSION.exec(written)) {
    const semitones = token[1] === undefined ? undefined : TENSIONS.get(token[1]);

    if (semitones !== undefined) {
      added.push(semitones);
    }
    read = TENSION.lastIndex;
  }
  const complete = base !== undefined && read === written.length;
  const quality = base?.[1] ?? "";
  const shape = SHAPES.find(([suffix]) => suffix === quality);

  if (!match || !shape || !complete) {
    throw new SceneError(
      `"${symbol}" is not a chord symbol.`,
      'Write a root, a quality and maybe a bass, like "Am7", "F#m7b5" or "C/E".',
    );
  }
  const [, rootName = "C", , bassName] = match;
  const root = readName(rootName).pc;
  const bass = bassName === undefined ? root : readName(bassName).pc;

  return {
    root,
    quality,
    bass,
    tones: shape[1].map((i) => classOf(root + i)),
    tensions: added.map((i) => classOf(root + i)),
    name: symbol.trim(),
  };
};

export interface Key {
  /** The tonic's pitch class. */
  readonly tonic: number;
  readonly minor: boolean;
  /** As written, such as "E" or "C#m". */
  readonly name: string;
}

/** Reads a key such as "E", "Bb", "F#m" or "A minor". */
export const keyNamed = (text: string): Key => {
  const match = /^([A-G][#b]?)\s*(m|min|minor|maj|major)?$/.exec(text.trim());

  if (!match) {
    throw new SceneError(
      `"${text}" is not a key.`,
      'Write a tonic, and m for minor: "E", "F#m", "Bb".',
    );
  }
  const [, tonic = "C", mode = ""] = match;

  return {
    tonic: readName(tonic).pc,
    minor: mode.startsWith("m") && !mode.startsWith("maj"),
    name: text.trim(),
  };
};

/** Scale-degree names by semitones above the tonic, as they're written against the major scale. */
export const SCALE_DEGREES = [
  "1",
  "b2",
  "2",
  "b3",
  "3",
  "4",
  "b5",
  "5",
  "b6",
  "6",
  "b7",
  "7",
] as const;

export type ScaleDegree = (typeof SCALE_DEGREES)[number];

/** A pitch's degree in a key, counted from the tonic: in A minor, C is "b3". */
export const scaleDegreeOf = (pitch: Pitch, key: Key): ScaleDegree =>
  SCALE_DEGREES[classOf(pitch - key.tonic)] ?? "1";
