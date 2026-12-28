/**
 * A piece of music as the tab player stores it: pitches, rhythms and harmony, never frets. Frets are derived for a
 * tuning (./fret.ts), and tab text is a lens over the piece (./text.ts). Everything here is pure.
 */
import { chordNamed, classOf, keyNamed, nameOf } from "@svjeez/tab";
import { Schema } from "effect";

/** A pitch as a MIDI note number: 60 is middle C, 64 the high E string. */
export const Pitch = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 127 }));
export type Pitch = typeof Pitch.Type;

/** A measure's id: random, made once, kept through every edit. Ops and spans point at measures by it. */
export const MeasureId = Schema.String.pipe(Schema.brand("MeasureId"));
export type MeasureId = typeof MeasureId.Type;

/** A fresh measure id. */
export const newMeasureId = (): MeasureId =>
  MeasureId.make(crypto.randomUUID().replaceAll("-", "").slice(0, 12));

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));

/**
 * An exact point in a measure, as a fraction of a whole note from its start: `{ n: 3, d: 8 }` is three eighths in.
 * Always in lowest terms, so two offsets are equal when their fields are; `offset()` makes one.
 */
export const Offset = Schema.Struct({
  n: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  d: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
}).check(
  Schema.makeFilter(({ n, d }) =>
    gcd(n, d) === 1 || (n === 0 && d === 1) ? undefined : "an offset is kept in lowest terms",
  ),
);
export type Offset = typeof Offset.Type;

/** The offset n/d, in lowest terms. */
export const offset = (n: number, d = 1): Offset => {
  const common = gcd(n, d) || 1;

  return n === 0 ? { n: 0, d: 1 } : { n: n / common, d: d / common };
};

export const ZERO: Offset = { n: 0, d: 1 };

export const addOffsets = (a: Offset, b: Offset): Offset =>
  offset(a.n * b.d + b.n * a.d, a.d * b.d);

/** Negative when `a` comes first, 0 when they are the same point. */
export const compareOffsets = (a: Offset, b: Offset): number => a.n * b.d - b.n * a.d;

/** A chord symbol `chordNamed` reads, such as "Am7", "Bbmaj7" or "C/E", kept as written; or "N.C." for no chord. */
export const ChordSymbol = Schema.String.check(
  Schema.makeFilter((text) => {
    if (text === "N.C.") {
      return undefined;
    }
    try {
      return chordNamed(text).name === text ? undefined : `"${text}" has spaces around it`;
    } catch {
      return `"${text}" is not a chord symbol: write a root, a quality and maybe a bass, like Am7, F#m7b5 or C/E, or N.C.`;
    }
  }),
);
export type ChordSymbol = typeof ChordSymbol.Type;

/** A key `keyNamed` reads, such as "F", "Bb" or "F#m", kept as written. */
export const KeyName = Schema.String.check(
  Schema.makeFilter((text) => {
    try {
      return keyNamed(text).name === text ? undefined : `"${text}" has spaces around it`;
    } catch {
      return `"${text}" is not a key: write a tonic, and m for minor, like F or F#m`;
    }
  }),
);
export type KeyName = typeof KeyName.Type;

/** A chord in effect from `at` in its measure until the next mark, across barlines. */
export const HarmonyMark = Schema.Struct({ at: Offset, chord: ChordSymbol });
export type HarmonyMark = typeof HarmonyMark.Type;

/** A key in effect from `at` in its measure until the next key mark, across barlines. */
export const KeyMark = Schema.Struct({ at: Offset, key: KeyName });
export type KeyMark = typeof KeyMark.Type;

/** A note value: 1 is a whole note, 4 a quarter, 32 a thirty-second. */
export const NoteValue = Schema.Literals([1, 2, 4, 8, 16, 32]);
export type NoteValue = typeof NoteValue.Type;

/** `count` notes in the time of `in`: `{ count: 3, in: 2 }` is a triplet. */
export const Tuplet = Schema.Struct({
  count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(2)),
  in: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});
export type Tuplet = typeof Tuplet.Type;

/**
 * How long a beat lasts. Every beat has its own, never carried from the beat before. Consecutive beats with equal
 * tuplets form groups: a group closes once it lasts `count` of its first beat's value.
 */
export const Duration = Schema.Struct({
  value: NoteValue,
  dots: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3 })),
  tuplet: Schema.optionalKey(Tuplet),
});
export type Duration = typeof Duration.Type;

/** A dead (muted) note: no pitch, only the string it is struck on. */
export const DeadNote = Schema.Struct({
  dead: Schema.Literal(true),
  string: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});
export type DeadNote = typeof DeadNote.Type;

/**
 * One note of a beat: a pitch, or a dead note. `string` pins it to a string (1 is the highest) when that string can
 * play it; otherwise the fret is chosen for it. Frets are never stored.
 */
export const Note = Schema.Struct({
  pitch: Schema.Union([Pitch, DeadNote]),
  string: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))),
  /** Held over from the same pitch in the beat before. */
  tied: Schema.optionalKey(Schema.Boolean),
  ghost: Schema.optionalKey(Schema.Boolean),
  harmonic: Schema.optionalKey(Schema.Boolean),
  /** Joins this note to the next one on its string: a hammer-on or pull-off, or a slide. */
  to: Schema.optionalKey(Schema.Literals(["slur", "slide"])),
  /** Bend in tones: 0.5 is a half step, 1 a full step. */
  bend: Schema.optionalKey(Schema.Finite),
  vibrato: Schema.optionalKey(Schema.Boolean),
});
export type Note = typeof Note.Type;

/** One rhythmic event. A beat with no notes is a rest; a `slash` rest is a lead sheet's rhythm slash. */
export const Beat = Schema.Struct({
  duration: Duration,
  notes: Schema.Array(Note),
  slash: Schema.optionalKey(Schema.Boolean),
});
export type Beat = typeof Beat.Type;

const sortedFilter = Schema.makeFilter(({ beats, harmony, keys }: MeasureContent) => {
  if (beats.length === 0) {
    return "a measure has at least one beat";
  }
  for (const marks of [harmony, keys]) {
    for (let i = 1; i < marks.length; i++) {
      const [before, after] = [marks[i - 1], marks[i]];

      if (before && after && compareOffsets(before.at, after.at) >= 0) {
        return "a measure's marks are in order, at most one at each offset";
      }
    }
  }
  return undefined;
});

const contentFields = {
  beats: Schema.Array(Beat),
  /** Chord marks, in order of `at`, at most one at each offset. */
  harmony: Schema.Array(HarmonyMark),
  /** Key marks, in order of `at`, at most one at each offset. */
  keys: Schema.Array(KeyMark),
  /** A multiplier of the measure's natural width, 1 or more. */
  width: Schema.optionalKey(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(1))),
};

/** What a measure holds, without its id: what a take or a text edit brings for one measure. */
export const MeasureContent = Schema.Struct(contentFields).check(sortedFilter);
export type MeasureContent = typeof MeasureContent.Type;

export const Measure = Schema.Struct({ id: MeasureId, ...contentFields }).check(sortedFilter);
export type Measure = typeof Measure.Type;

/** The time signature: `beats` of `unit` notes a measure. It is what new measures fill; beats set real lengths. */
export const Meter = Schema.Struct({
  beats: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 32 })),
  unit: Schema.Literals([1, 2, 4, 8, 16, 32]),
});
export type Meter = typeof Meter.Type;

export const Piece = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  /** Open strings, highest (string 1) first. */
  tuning: Schema.Array(Pitch).check(Schema.isMinLength(1)),
  meter: Meter,
  /** Quarter notes a minute. */
  tempo: Schema.Finite.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  measures: Schema.Array(Measure).check(Schema.isMinLength(1)),
}).check(
  Schema.makeFilter(({ measures }) =>
    new Set(measures.map((m) => m.id)).size === measures.length
      ? undefined
      : "every measure has its own id",
  ),
);
export type Piece = typeof Piece.Type;

/** Standard tuning, E4 down to E2. */
export const STANDARD: ReadonlyArray<Pitch> = [64, 59, 55, 50, 45, 40];

/** How long a beat lasts, exactly, in whole notes. */
export const lengthOfBeat = ({ duration: { value, dots, tuplet } }: Beat): Offset =>
  offset((2 ** (dots + 1) - 1) * (tuplet?.in ?? 1), 2 ** dots * value * (tuplet?.count ?? 1));

/** How long a measure's beats last together, in whole notes. */
export const lengthOfMeasure = ({ beats }: { readonly beats: ReadonlyArray<Beat> }): Offset =>
  beats.reduce((sum, beat) => addOffsets(sum, lengthOfBeat(beat)), ZERO);

/**
 * A point in the piece: an offset into a measure, or `"end"`, the end of that measure however long it grows. A span
 * covering whole measures ends at the last one's `"end"`.
 */
export const Position = Schema.Struct({
  measure: MeasureId,
  at: Schema.Union([Offset, Schema.Literal("end")]),
});
export type Position = typeof Position.Type;

/** A stretch of the piece, `from` included, `to` not. Selections, loops, takes and drills all point with one. */
export const Span = Schema.Struct({ from: Position, to: Position });
export type Span = typeof Span.Type;

/** The chord and key in effect at a point; none before the first mark, and no chord after an "N.C.". */
export interface Harmony {
  readonly chord: ChordSymbol | undefined;
  readonly key: KeyName | undefined;
}

/** The chord and key in effect at a position: the last marks at or before it, across barlines. Nothing for an unknown measure. */
export const harmonyAt = (piece: Piece, position: Position): Harmony | undefined => {
  const index = piece.measures.findIndex((m) => m.id === position.measure);

  if (index === -1) {
    return undefined;
  }
  const before = <A extends { readonly at: Offset }>(pick: (m: Measure) => ReadonlyArray<A>) => {
    for (let i = index; i >= 0; i--) {
      const measure = piece.measures[i];
      const marks = measure ? pick(measure) : [];
      const found = marks.findLast(
        (mark) => i < index || position.at === "end" || compareOffsets(mark.at, position.at) <= 0,
      );

      if (found) {
        return found;
      }
    }
    return undefined;
  };
  const chord = before((m) => m.harmony)?.chord;

  return { chord: chord === "N.C." ? undefined : chord, key: before((m) => m.keys)?.key };
};

const FLAT_MAJORS = new Set([5, 10, 3, 8, 1, 6]);

/** Whether a key with this tonic is written with flats: F, Bb, Eb, Ab, Db, Gb and their relative minors. */
const flatKey = (tonic: number, minor: boolean) =>
  FLAT_MAJORS.has(classOf(tonic + (minor ? 3 : 0)));

/**
 * A pitch's name in its harmony: with flats in a flat key, or, with no key, over a chord whose root is spelled flat or
 * that would be a flat key; sharps otherwise.
 */
export const spell = (pitch: Pitch, harmony: Harmony, { octave = true } = {}): string => {
  const key = harmony.key === undefined ? undefined : keyNamed(harmony.key);
  const chord = harmony.chord === undefined ? undefined : chordNamed(harmony.chord);
  const flats = key
    ? flatKey(key.tonic, key.minor)
    : chord !== undefined &&
      (/^[A-G]b/.test(chord.name) ||
        flatKey(chord.root, chord.quality.startsWith("m") && !chord.quality.startsWith("maj")));

  return nameOf(pitch, { flats, octave });
};

/** One beat on the piece's clock. Seconds start at 0 on the first beat, at the piece's tempo. */
export interface TimelineBeat {
  /** Counted across the whole piece from 0. */
  readonly index: number;
  readonly measure: number;
  /** Where it starts in its measure. */
  readonly at: Offset;
  readonly length: Offset;
  readonly start: number;
  readonly end: number;
}

export interface TimelineMeasure {
  readonly id: MeasureId;
  readonly index: number;
  readonly length: Offset;
  readonly start: number;
  readonly end: number;
  readonly beats: ReadonlyArray<TimelineBeat>;
}

/** When every measure and beat plays, and which measure an id names. */
export interface Timeline {
  readonly bpm: number;
  /** Seconds from the first beat to the end of the last. */
  readonly duration: number;
  readonly measures: ReadonlyArray<TimelineMeasure>;
  readonly beats: ReadonlyArray<TimelineBeat>;
  readonly indexOf: ReadonlyMap<MeasureId, number>;
}

const toNumber = ({ n, d }: Offset) => n / d;

/** The piece's timeline: measure index and id both ways, and each beat's offset and seconds, at the piece's tempo. */
export const timeline = (piece: Piece): Timeline => {
  const whole = (4 * 60) / piece.tempo;
  let start = 0;
  let index = 0;
  const measures = piece.measures.map((measure, m): TimelineMeasure => {
    let at = ZERO;
    const beats = measure.beats.map((beat): TimelineBeat => {
      const length = lengthOfBeat(beat);
      const placed = {
        index: index++,
        measure: m,
        at,
        length,
        start: start + toNumber(at) * whole,
        end: start + toNumber(addOffsets(at, length)) * whole,
      };
      at = addOffsets(at, length);

      return placed;
    });
    const placed = {
      id: measure.id,
      index: m,
      length: at,
      start,
      end: start + toNumber(at) * whole,
      beats,
    };
    start = placed.end;

    return placed;
  });

  return {
    bpm: piece.tempo,
    duration: start,
    measures,
    beats: measures.flatMap((m) => m.beats),
    indexOf: new Map(measures.map((m) => [m.id, m.index])),
  };
};

/** Where a position falls in its measure, as a fraction of a whole note, `"end"` and offsets past the end at its length. */
const offsetIn = (measure: TimelineMeasure, at: Position["at"]): Offset =>
  at === "end" || compareOffsets(at, measure.length) > 0 ? measure.length : at;

/** When a position plays, in seconds; nothing for an unknown measure. */
export const secondsAt = (line: Timeline, position: Position): number | undefined => {
  const measure = line.measures[line.indexOf.get(position.measure) ?? -1];

  return (
    measure && measure.start + toNumber(offsetIn(measure, position.at)) * ((4 * 60) / line.bpm)
  );
};

/** The position playing at a time, held to the piece's start and end; nothing for an empty timeline. */
export const positionAt = (line: Timeline, seconds: number): Position | undefined => {
  const measure = line.measures.find((m) => seconds < m.end) ?? line.measures.at(-1);

  if (!measure) {
    return undefined;
  }
  const into = Math.max(0, Math.min(measure.end, seconds) - measure.start) / ((4 * 60) / line.bpm);
  // Times land on the 1/960th of a whole note nearest, which every note value and common tuplet hits exactly.
  const at = offset(Math.round(into * 960), 960);

  return { measure: measure.id, at: compareOffsets(at, measure.length) >= 0 ? "end" : at };
};

/** The beat sounding at a position: the one it falls in, or the last for the measure's end. */
export const beatAt = (line: Timeline, position: Position): TimelineBeat | undefined => {
  const measure = line.measures[line.indexOf.get(position.measure) ?? -1];

  if (!measure) {
    return undefined;
  }
  const at = offsetIn(measure, position.at);

  return (
    measure.beats.findLast(
      (beat) => compareOffsets(beat.at, at) <= 0 && compareOffsets(at, measure.length) < 0,
    ) ?? measure.beats.at(-1)
  );
};

/** A span placed on the timeline: the measures it touches and the beats it overlaps (indexes, both ends included), and its seconds. */
export interface Resolved {
  readonly measures: { readonly from: number; readonly to: number };
  readonly beats: { readonly from: number; readonly to: number };
  readonly start: number;
  readonly end: number;
}

/**
 * Where a span is now. A span lives through edits around it and inside it; once a measure it starts or ends in is
 * deleted, or its ends come out of order, it is `"orphaned"`.
 */
export const resolveSpan = (line: Timeline, span: Span): Resolved | "orphaned" => {
  const first = line.measures[line.indexOf.get(span.from.measure) ?? -1];
  const last = line.measures[line.indexOf.get(span.to.measure) ?? -1];

  if (!first || !last) {
    return "orphaned";
  }
  const start = secondsAt(line, span.from) ?? 0;
  const end = secondsAt(line, span.to) ?? 0;

  if (end < start || (end === start && first.index !== last.index)) {
    return "orphaned";
  }
  const touched = line.beats.filter((beat) => beat.end > start + 1e-9 && beat.start < end - 1e-9);
  const atStart = beatAt(line, span.from);
  const beats = touched.length > 0 ? touched : atStart ? [atStart] : [];
  // A span ending at a measure's start touches the measure before it, not that one.
  const lastMeasure =
    last.index > first.index && span.to.at !== "end" && compareOffsets(span.to.at, ZERO) === 0
      ? last.index - 1
      : last.index;

  return {
    measures: { from: first.index, to: lastMeasure },
    beats: { from: beats[0]?.index ?? 0, to: beats.at(-1)?.index ?? 0 },
    start,
    end,
  };
};

/** The span of whole measures `a` to `b`, counted from 0, both included; nothing when out of range. */
export const spanOfMeasures = (piece: Piece, a: number, b: number): Span | undefined => {
  const from = piece.measures[Math.min(a, b)];
  const to = piece.measures[Math.max(a, b)];

  return from && to
    ? { from: { measure: from.id, at: ZERO }, to: { measure: to.id, at: "end" } }
    : undefined;
};

/** The ids of the measures a span touches, in order; nothing when it is orphaned. */
export const measuresOfSpan = (piece: Piece, span: Span): ReadonlyArray<MeasureId> | undefined => {
  const resolved = resolveSpan(timeline(piece), span);

  return resolved === "orphaned"
    ? undefined
    : piece.measures.slice(resolved.measures.from, resolved.measures.to + 1).map((m) => m.id);
};

/** A measure's number as people say it, from 1, by id; "?" for one the piece doesn't have. */
export const measureNumber = (piece: Piece, id: MeasureId): string => {
  const index = piece.measures.findIndex((m) => m.id === id);

  return index === -1 ? "?" : String(index + 1);
};
