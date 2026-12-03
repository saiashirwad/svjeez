/**
 * Frets, derived: where each note of a piece is played for its tuning, and the piece as the string/fret `Score` that
 * @svjeez/tab draws and plays. Nothing here is stored.
 */
import { distanceOf, fingerings, nameOf, tuningPitches } from "@svjeez/tab";
import type {
  Beat as TabBeat,
  Fretted,
  Measure as TabMeasure,
  Note as TabNote,
  Score,
  Tuplet as TabTuplet,
} from "@svjeez/tab";
import { addOffsets, compareOffsets, lengthOfBeat, ZERO } from "./piece.ts";
import type { Beat, Measure, Offset, Piece, Pitch } from "./piece.ts";

/** The highest fret a note is placed on. */
export const MAX_FRET = 24;

/** Where a note is played: a string and a fret, or `"x"` for a dead note. */
export interface Fret {
  readonly string: number;
  readonly fret: number | "x";
}

/** A note's pitch, or nothing for a dead note. */
const pitchOf = (note: Beat["notes"][number]): Pitch | undefined =>
  typeof note.pitch === "number" ? note.pitch : undefined;

/** Open strings with those in `taken` out of reach: no fret reaches a pitch below -Infinity. */
const freeOf = (tuning: ReadonlyArray<Pitch>, taken: ReadonlySet<number>) =>
  tuning.map((pitch, i) => (taken.has(i + 1) ? Number.NEGATIVE_INFINITY : pitch));

/** How many ways of fingering the piece so far are kept, and how many fingerings each beat tries per way. */
const KEPT = 8;
const TRIED = 6;
/** How much a fret of straying from where the line has sat costs, against a fret of moving the hand. */
const STRAY = 0.5;

/** One way of fingering the beats so far, ending with the last beat's frets. */
interface Path {
  /** How far the hand has moved, and strayed from where the line sat. */
  readonly cost: number;
  /** The positions of the beats so far that fret anything, summed and counted. */
  readonly sum: number;
  readonly count: number;
  /** Where the hand is: the last fretted beat's notes. */
  readonly hand: ReadonlyArray<Fretted>;
  /** The last beat's notes, for ties. */
  readonly last: ReadonlyArray<{
    readonly pitch: Pitch | undefined;
    readonly at: Fret | undefined;
  }>;
  /** The string a slur or slide from the last beat goes on along. */
  readonly along: number | undefined;
  readonly frets: ReadonlyArray<Fret | undefined>;
  readonly before: Path | undefined;
}

/** Fingerings for `pitches` on the free strings: within four frets, else five, else anywhere; else each note on its own. */
const waysOf = (
  pitches: ReadonlyArray<Pitch>,
  free: ReadonlyArray<Pitch>,
): ReadonlyArray<ReadonlyArray<Fretted>> => {
  for (const span of [4, 5, MAX_FRET]) {
    const ways = fingerings(pitches, free, { frets: MAX_FRET, span });

    if (ways.length > 0) {
      return ways;
    }
  }
  // Too many notes for the free strings together: each takes the lowest free string it can, as far as they go.
  const taken = new Set<number>();

  return [
    pitches.flatMap((pitch) => {
      const alone = fingerings(
        [pitch],
        free.map((p, i) => (taken.has(i + 1) ? Number.NEGATIVE_INFINITY : p)),
        {
          frets: MAX_FRET,
        },
      )[0]?.[0];

      if (alone) {
        taken.add(alone.string);
      }
      return alone ? [alone] : [];
    }),
  ];
};

/**
 * The ways one beat extends a path. Dead notes and notes pinned to a string that plays them are `fixed`; a tie stays
 * on the string it holds from; the rest try the fingerings nearest where the hand is (a lone note after a slur or
 * slide on the same string when it can), each costing the hand's move plus its stray from the line's position.
 */
const extend = (
  path: Path,
  beat: Beat,
  fixed: ReadonlyArray<Fret | undefined>,
  tuning: ReadonlyArray<Pitch>,
  ways: (
    rest: ReadonlyArray<Pitch>,
    taken: ReadonlySet<number>,
  ) => ReadonlyArray<ReadonlyArray<Fretted>>,
): ReadonlyArray<Path> => {
  const placed = [...fixed];
  const taken = new Set(fixed.flatMap((f) => (f ? [f.string] : [])));

  for (const [i, note] of beat.notes.entries()) {
    const pitch = pitchOf(note);
    const held = note.tied
      ? path.last.find((b) => b.pitch === pitch && b.at !== undefined)?.at
      : undefined;

    if (placed[i] === undefined && held && !taken.has(held.string)) {
      placed[i] = held;
      taken.add(held.string);
    }
  }
  const rest = beat.notes.flatMap((note, i) => {
    const pitch = pitchOf(note);

    return placed[i] === undefined && pitch !== undefined ? [{ i, pitch }] : [];
  });
  const pitches = rest.map((r) => r.pitch);
  const along = path.along === undefined ? undefined : tuning[path.along - 1];
  const slid =
    rest.length === 1 && path.along !== undefined && along !== undefined && !taken.has(path.along)
      ? (pitches[0] ?? 0) - along
      : -1;
  const options =
    rest.length === 0
      ? [[]]
      : slid >= 0 && slid <= MAX_FRET && path.along !== undefined
        ? [[{ string: path.along, fret: slid }]]
        : ways(pitches, taken)
            .map((way) => ({ way, move: distanceOf(path.hand, way) }))
            .toSorted((a, b) => a.move - b.move)
            .slice(0, TRIED)
            .map(({ way }) => way);

  return options.map((way) => {
    const frets = [...placed];
    const left = [...rest];

    for (const f of way) {
      const k = left.findIndex((r) => r.pitch === (tuning[f.string - 1] ?? 0) + f.fret);
      const match = left[k];

      if (match) {
        frets[match.i] = f;
        left.splice(k, 1);
      }
    }
    const fretted = frets.flatMap((f) =>
      f && f.fret !== "x" ? [{ string: f.string, fret: f.fret }] : [],
    );
    const up = fretted.filter((f) => f.fret > 0);
    const position = up.reduce((sum, f) => sum + f.fret, 0) / Math.max(1, up.length);
    const stray =
      up.length === 0 || path.count === 0 ? 0 : STRAY * Math.abs(position - path.sum / path.count);
    const lone = beat.notes.length === 1 ? beat.notes[0] : undefined;

    return {
      cost: path.cost + (fretted.length > 0 ? distanceOf(path.hand, fretted) : 0) + stray,
      sum: path.sum + (up.length > 0 ? position : 0),
      count: path.count + (up.length > 0 ? 1 : 0),
      hand: fretted.length > 0 ? fretted : path.hand,
      last: beat.notes.map((note, i) => ({ pitch: pitchOf(note), at: frets[i] })),
      along: lone?.to !== undefined ? frets[0]?.string : undefined,
      frets,
      before: path,
    };
  });
};

/**
 * Every note's fret, per measure, per beat, in the notes' order: a pinned string when it can play the pitch (0 to 24),
 * else the fingering that moves the hand least over the whole piece, as `parseNotes` fingers a line. Retuning keeps
 * the pitches and moves the frets. A note no string can reach has nothing; `unplayable` names them.
 */
export const fretsOf = (
  piece: Pick<Piece, "tuning" | "measures">,
): ReadonlyArray<ReadonlyArray<ReadonlyArray<Fret | undefined>>> => {
  const { tuning } = piece;
  let paths: ReadonlyArray<Path> = [
    {
      cost: 0,
      sum: 0,
      count: 0,
      hand: [],
      last: [],
      along: undefined,
      frets: [],
      before: undefined,
    },
  ];

  for (const beat of piece.measures.flatMap((m) => m.beats)) {
    const fixed = beat.notes.map((note): Fret | undefined => {
      const pitch = pitchOf(note);
      const string = typeof note.pitch === "number" ? note.string : note.pitch.string;
      const open = string === undefined ? undefined : tuning[string - 1];

      if (string === undefined || open === undefined) {
        return undefined;
      }
      if (pitch === undefined) {
        return { string, fret: "x" };
      }
      return pitch - open >= 0 && pitch - open <= MAX_FRET
        ? { string, fret: pitch - open }
        : undefined;
    });
    // Two notes pinned to one string: the first keeps it.
    const once = fixed.map((f, i) =>
      f && fixed.findIndex((g) => g?.string === f.string) === i ? f : undefined,
    );
    const cache = new Map<string, ReadonlyArray<ReadonlyArray<Fretted>>>();
    const ways = (rest: ReadonlyArray<Pitch>, taken: ReadonlySet<number>) => {
      const key = [...taken].toSorted((a, b) => a - b).join(",");
      const found = cache.get(key) ?? waysOf(rest, freeOf(tuning, taken));
      cache.set(key, found);

      return found;
    };

    paths = paths
      .flatMap((path) => extend(path, beat, once, tuning, ways))
      .toSorted((a, b) => a.cost - b.cost)
      .slice(0, KEPT);
  }
  const chosen: Array<ReadonlyArray<Fret | undefined>> = [];

  for (let path = paths[0]; path?.before !== undefined; path = path.before) {
    chosen.push(path.frets);
  }
  chosen.reverse();
  let next = 0;

  return piece.measures.map((measure) => measure.beats.map(() => chosen[next++] ?? []));
};

/**
 * What can't be played in these beats on this tuning, one line each: a pitch no string reaches, a chord with more
 * notes than strings, a dead note on a string the tuning lacks. Empty when all can be fretted.
 */
export const unplayable = (
  beats: ReadonlyArray<Beat>,
  tuning: ReadonlyArray<Pitch>,
  where = "",
): ReadonlyArray<string> =>
  beats.flatMap((beat, b) => {
    const pitches = beat.notes.flatMap((note) => {
      const pitch = pitchOf(note);

      return pitch === undefined ? [] : [pitch];
    });
    const dead = beat.notes.flatMap((note) =>
      typeof note.pitch === "number" ? [] : [note.pitch.string],
    );
    const at = `beat ${b + 1}${where}`;
    const problems: Array<string> = [];

    for (const string of dead) {
      if (string > tuning.length) {
        problems.push(
          `${at}: a dead note on string ${string}, but the tuning has ${tuning.length} strings`,
        );
      }
    }
    const reach = freeOf(tuning, new Set(dead));
    const lost = pitches.filter(
      (p) => !reach.some((open) => p - open >= 0 && p - open <= MAX_FRET),
    );

    if (lost.length > 0) {
      problems.push(
        `${at}: ${lost.map((p) => nameOf(p)).join(", ")} is out of reach (open strings ${tuning.map((p) => nameOf(p)).join(" ")}, ${MAX_FRET} frets)`,
      );
    } else if (
      pitches.length > 0 &&
      fingerings(pitches, reach, { frets: MAX_FRET, span: MAX_FRET }).length === 0
    ) {
      problems.push(
        `${at}: ${pitches.map((p) => nameOf(p)).join("+")} can't be played together: not enough strings`,
      );
    }
    return problems;
  });

/**
 * The tuning as note names, highest first, for `TabProps.tuning`: plain names ("E B G D A E") when `tuningPitches`
 * reads them back to the same pitches, else each with its octave.
 */
export const tuningNames = (tuning: ReadonlyArray<Pitch>): ReadonlyArray<string> => {
  const plain = tuning.map((p) => nameOf(p, { octave: false }));
  const read = tuningPitches(plain);

  return read.every((p, i) => p === tuning[i]) ? plain : tuning.map((p) => nameOf(p));
};

/**
 * Splits a measure's beats into tuplet groups, as @svjeez/tab groups them: by sharing one tuplet object. A run of
 * beats with equal tuplets closes a group once it lasts `count` of its first beat's value.
 */
const tupletsOf = (beats: ReadonlyArray<Beat>): ReadonlyArray<TabTuplet | undefined> => {
  const groups: Array<TabTuplet | undefined> = [];
  let open: { readonly tuplet: TabTuplet; readonly target: Offset; filled: Offset } | undefined;

  for (const beat of beats) {
    const { tuplet } = beat.duration;

    if (!tuplet) {
      open = undefined;
      groups.push(undefined);
      continue;
    }
    // Lengths before the tuplet scales them.
    const plain = lengthOfBeat({
      ...beat,
      duration: { value: beat.duration.value, dots: beat.duration.dots },
    });

    if (!open || open.tuplet.count !== tuplet.count || open.tuplet.in !== tuplet.in) {
      open = {
        tuplet: { count: tuplet.count, in: tuplet.in },
        target: { n: plain.n * tuplet.count, d: plain.d },
        filled: ZERO,
      };
    }
    groups.push(open.tuplet);
    open.filled = addOffsets(open.filled, plain);

    if (compareOffsets(open.filled, open.target) >= 0) {
      open = undefined;
    }
  }
  return groups;
};

/** Which beat of a measure each mark lands on: the beat it falls in. Marks past the last beat land on nothing. */
const landing = (measure: Measure, at: Offset): number => {
  let start = ZERO;

  for (const [i, beat] of measure.beats.entries()) {
    const end = addOffsets(start, lengthOfBeat(beat));

    if (compareOffsets(at, end) < 0) {
      return i;
    }
    start = end;
  }
  return -1;
};

/** The chord and key markers one beat carries in @svjeez/tab's score. */
interface Marks {
  chord?: string;
  key?: string;
}

/** What @svjeez/tab needs to draw and play a piece. */
export interface Render {
  readonly score: Score;
  /** For `TabProps.tuning`. */
  readonly tuning: ReadonlyArray<string>;
  /** For `TabProps.play.bpm`. */
  readonly bpm: number;
}

/**
 * The piece as @svjeez/tab's string/fret score, so its renderer, playback and fretboard work unchanged. Each chord or
 * key mark sits on the beat it falls in (the later wins when two share a beat), "N.C." as `-`; a mark past a
 * measure's last beat moves to the next measure's first. Slash beats are rests. A note no string reaches is left out.
 */
export const renderOf = (piece: Piece): Render => {
  const frets = fretsOf(piece);
  let carried: Marks = {};

  const measures = piece.measures.map((measure, m): TabMeasure => {
    const marks: Array<Marks> = measure.beats.map(() => ({}));
    const first = marks[0];

    if (first) {
      Object.assign(first, carried);
    }
    carried = {};
    for (const { at, chord } of measure.harmony) {
      const target = marks[landing(measure, at)] ?? carried;
      target.chord = chord === "N.C." ? "-" : chord;
    }
    for (const { at, key } of measure.keys) {
      const target = marks[landing(measure, at)] ?? carried;
      target.key = key;
    }
    const tuplets = tupletsOf(measure.beats);
    const beats = measure.beats.map((beat, b): TabBeat => {
      const tuplet = tuplets[b];
      const mark = marks[b] ?? {};
      const notes = beat.slash
        ? []
        : beat.notes.flatMap((note, n): ReadonlyArray<TabNote> => {
            const at = frets[m]?.[b]?.[n];

            return at
              ? [
                  {
                    string: at.string,
                    fret: at.fret,
                    ...(note.ghost && { ghost: true }),
                    ...(note.harmonic && { harmonic: true }),
                    ...(note.tied && { tied: true }),
                    ...(note.to && { to: note.to }),
                    ...(note.bend !== undefined && { bend: note.bend }),
                    ...(note.vibrato && { vibrato: true }),
                  },
                ]
              : [];
          });

      return {
        duration: beat.duration.value,
        dots: beat.duration.dots,
        ...(tuplet && { tuplet }),
        notes,
        ...(mark.chord !== undefined && { chord: mark.chord }),
        ...(mark.key !== undefined && { key: mark.key }),
      };
    });

    return { beats, ...(measure.width !== undefined && { width: measure.width }) };
  });

  return { score: { measures }, tuning: tuningNames(piece.tuning), bpm: piece.tempo };
};
