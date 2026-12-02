/**
 * What each note does against its chord: its degree, whether it is a chord tone, a tension or outside, where it goes
 * next, the triads a line spells and how a chord moves to the next. One module, so the Degrees layer and the study view
 * agree. Everything here is pure.
 */
import {
  chordNamed,
  chordOf,
  classOf,
  distanceOf,
  fingerings,
  lengthOf,
  nameOf,
  soundOf,
  tuningPitches,
} from "@svjeez/tab";
import type { Chord, Fretted, Note, Score } from "@svjeez/tab";

/** How a note stands against the chord: one of its tones, a tension (its extension or a note of its chord-scale), or neither. */
export type Role = "tone" | "tension" | "outside";

const semitonesOf = (pitch: number, chord: Chord) => classOf(pitch - chord.root);

/** Whether the chord has a 7th or extensions, so its 2nd, 4th and 6th are the 9th, 11th and 13th. */
const isExtended = (chord: Chord) => {
  const tones = chord.tones.map((pc) => classOf(pc - chord.root));

  return (
    chord.tensions.length > 0 ||
    tones.some((s) => s === 10 || s === 11 || (chord.quality === "dim7" && s === 9))
  );
};

/**
 * The name of a note a number of semitones over a chord's root, as the chord calls it: "R", "b9", "9", "#9", "3",
 * "11", "#11", "5", "b13", "13", "b7", "7". A chord with no 7th or extensions keeps the plain names: "b2", "4", "b5".
 */
export const degreeName = (semitones: number, chord: Chord): string => {
  const tones = new Set(chord.tones.map((pc) => classOf(pc - chord.root)));
  const extended = isExtended(chord);

  switch (classOf(semitones)) {
    case 0:
      return "R";
    case 1:
      return extended ? "b9" : "b2";
    case 2:
      return extended && !tones.has(2) ? "9" : "2";
    case 3:
      return extended && tones.has(4) ? "#9" : "b3";
    case 4:
      return "3";
    case 5:
      return extended && !tones.has(5) ? "11" : "4";
    case 6:
      return extended && !tones.has(6) && !chord.name.includes("b5") ? "#11" : "b5";
    case 7:
      return "5";
    case 8:
      return tones.has(8) || chord.name.includes("#5") ? "#5" : extended ? "b13" : "b6";
    case 9:
      return chord.quality === "dim7" ? "bb7" : extended && !tones.has(9) ? "13" : "6";
    case 10:
      return "b7";
    default:
      return "7";
  }
};

/** A pitch's degree over a chord, named as the chord calls it. */
export const degreeLabel = (pitch: number, chord: Chord): string =>
  degreeName(semitonesOf(pitch, chord), chord);

/** A scale: its name and the semitones over the root. */
export interface Scale {
  readonly name: string;
  readonly steps: ReadonlyArray<number>;
}

const MAJOR: Scale = { name: "Ionian", steps: [0, 2, 4, 5, 7, 9, 11] };
const LYDIAN: Scale = { name: "Lydian", steps: [0, 2, 4, 6, 7, 9, 11] };
const MIXOLYDIAN: Scale = { name: "Mixolydian", steps: [0, 2, 4, 5, 7, 9, 10] };
const LYDIAN_DOMINANT: Scale = { name: "Lydian dominant", steps: [0, 2, 4, 6, 7, 9, 10] };
const ALTERED: Scale = { name: "altered", steps: [0, 1, 3, 4, 6, 8, 10] };
const HALF_WHOLE: Scale = { name: "half-whole diminished", steps: [0, 1, 3, 4, 6, 7, 9, 10] };
const DORIAN: Scale = { name: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10] };
const AEOLIAN: Scale = { name: "Aeolian", steps: [0, 2, 3, 5, 7, 8, 10] };
const LOCRIAN: Scale = { name: "Locrian", steps: [0, 1, 3, 5, 6, 8, 10] };
const LOCRIAN_NATURAL_2: Scale = { name: "Locrian natural 2", steps: [0, 2, 3, 5, 6, 8, 10] };
const WHOLE_HALF: Scale = { name: "whole-half diminished", steps: [0, 2, 3, 5, 6, 8, 9, 11] };
const MELODIC_MINOR: Scale = { name: "melodic minor", steps: [0, 2, 3, 5, 7, 9, 11] };
const WHOLE_TONE: Scale = { name: "whole tone", steps: [0, 2, 4, 6, 8, 10] };
const LYDIAN_AUGMENTED: Scale = { name: "Lydian augmented", steps: [0, 2, 4, 6, 8, 9, 11] };
const HARMONIC_MINOR: Scale = { name: "harmonic minor", steps: [0, 2, 3, 5, 7, 8, 11] };

/**
 * The scale a chord is usually played over, from its quality and what its symbol adds: Bm9 is Dorian, Δ7#11 Lydian,
 * 7#9b13 altered, 13 Mixolydian.
 */
export const chordScaleOf = (chord: Chord): Scale => {
  const added = new Set(chord.tensions.map((pc) => semitonesOf(pc, chord)));

  switch (chord.quality) {
    case "7":
      return added.has(3) || added.has(8) || (added.has(1) && added.has(6))
        ? ALTERED
        : added.has(1)
          ? HALF_WHOLE
          : added.has(6)
            ? LYDIAN_DOMINANT
            : MIXOLYDIAN;
    case "m7":
    case "m":
      return added.has(8) ? AEOLIAN : DORIAN;
    case "m6":
      return DORIAN;
    case "m7b5":
      return added.has(2) ? LOCRIAN_NATURAL_2 : LOCRIAN;
    case "dim":
    case "dim7":
      return WHOLE_HALF;
    case "mMaj7":
      return MELODIC_MINOR;
    case "aug":
      return WHOLE_TONE;
    case "7sus4":
    case "sus4":
    case "5":
      return MIXOLYDIAN;
    default:
      return added.has(6) ? LYDIAN : MAJOR;
  }
};

/**
 * The scales worth hearing over a chord, the usual one first: Bm11 is Dorian, Aeolian or melodic minor, Δ7#11 Lydian or
 * Lydian augmented, 7#9b13 altered or half-whole.
 */
export const scalesOf = (chord: Chord): ReadonlyArray<Scale> => {
  const usual = chordScaleOf(chord);
  const added = new Set(chord.tensions.map((pc) => semitonesOf(pc, chord)));
  const others = (() => {
    switch (chord.quality) {
      case "7":
        return usual === ALTERED || usual === HALF_WHOLE
          ? [ALTERED, HALF_WHOLE]
          : [LYDIAN_DOMINANT, MIXOLYDIAN];
      case "m7":
      case "m":
        return [DORIAN, AEOLIAN, MELODIC_MINOR];
      case "m6":
        return [DORIAN, MELODIC_MINOR];
      case "m7b5":
        return [LOCRIAN, LOCRIAN_NATURAL_2];
      case "dim":
      case "dim7":
        return [WHOLE_HALF, HALF_WHOLE];
      case "mMaj7":
        return [MELODIC_MINOR, HARMONIC_MINOR];
      case "aug":
        return [WHOLE_TONE, LYDIAN_AUGMENTED];
      case "7sus4":
      case "sus4":
      case "5":
        return [MIXOLYDIAN, DORIAN];
      default:
        return added.has(6) ? [LYDIAN, LYDIAN_AUGMENTED] : [MAJOR, LYDIAN];
    }
  })();

  return [usual, ...others.filter(({ name }) => name !== usual.name)];
};

/** Whether a chord is written with flats: its root is, or it is F, whose key is. */
export const flatsOf = (chord: Chord): boolean => /^[A-G]b/.test(chord.name) || chord.root === 5;

/** A scale as a person says it: "B Dorian". */
export const scaleName = (chord: Chord): string =>
  `${nameOf(chord.root, { octave: false, flats: flatsOf(chord) })} ${chordScaleOf(chord).name}`;

/** How a pitch stands against a chord. */
export const roleOf = (pitch: number, chord: Chord): Role => {
  const pc = classOf(pitch);

  if (pc === chord.bass || chord.tones.includes(pc)) {
    return "tone";
  }

  return chord.tensions.includes(pc) ||
    chordScaleOf(chord).steps.includes(semitonesOf(pitch, chord))
    ? "tension"
    : "outside";
};

/** The chord's tones and tensions, each with its degree, from the root up: for the chord panel. */
export const spellingOf = (
  chord: Chord,
): ReadonlyArray<{ readonly name: string; readonly degree: string; readonly role: Role }> => {
  const flats = flatsOf(chord);

  return [...new Set([...chord.tones, ...chord.tensions])]
    .toSorted((a, b) => classOf(a - chord.root) - classOf(b - chord.root))
    .map((pc) => ({
      name: nameOf(pc, { octave: false, flats }),
      degree: degreeName(classOf(pc - chord.root), chord),
      role: chord.tones.includes(pc) ? "tone" : "tension",
    }));
};

/** The chord's 3rd and 7th as pitch classes: its guide tones. A chord without one has none for it. */
export const guideTonesOf = (chord: Chord) => ({
  third: chord.tones.find((pc) => [3, 4].includes(semitonesOf(pc, chord))),
  seventh: chord.tones.find(
    (pc) =>
      [10, 11].includes(semitonesOf(pc, chord)) ||
      (chord.quality === "dim7" && semitonesOf(pc, chord) === 9),
  ),
});

type Pair = readonly [from: number | undefined, to: number | undefined];

/** One guide tone of a chord moving to the next chord's: which it is, and the pitch classes and names either end. */
export interface GuideLine {
  readonly tone: "3rd" | "7th";
  readonly from: number;
  readonly to: number;
  readonly fromName: string;
  readonly toName: string;
}

/** Each guide tone of a chord and where it goes in the next chord's: whichever pairing moves least. */
export const guideLines = (from: Chord, to: Chord): ReadonlyArray<GuideLine> => {
  const [a, b] = [guideTonesOf(from), guideTonesOf(to)];
  const cost = (pairs: ReadonlyArray<Pair>) =>
    pairs.reduce(
      (sum, [x, y]) =>
        x === undefined || y === undefined ? sum : sum + Math.min(classOf(x - y), classOf(y - x)),
      0,
    );
  const straight: ReadonlyArray<Pair> = [
    [a.third, b.third],
    [a.seventh, b.seventh],
  ];
  const crossed: ReadonlyArray<Pair> = [
    [a.third, b.seventh],
    [a.seventh, b.third],
  ];

  return (cost(crossed) <= cost(straight) ? crossed : straight).flatMap(([x, y], at) =>
    x === undefined || y === undefined
      ? []
      : [
          {
            tone: at === 0 ? ("3rd" as const) : ("7th" as const),
            from: x,
            to: y,
            fromName: nameOf(x, { octave: false, flats: flatsOf(from) }),
            toName: nameOf(y, { octave: false, flats: flatsOf(to) }),
          },
        ],
  );
};

/** The guide tones' names either end of their move: "D → F#". */
export const guideMotion = (
  from: Chord,
  to: Chord,
): ReadonlyArray<{ readonly from: string; readonly to: string }> =>
  guideLines(from, to).map(({ fromName, toName }) => ({ from: fromName, to: toName }));

/** A place on the neck: its string (1 is the highest), fret and the pitch it sounds. */
export interface Spot {
  readonly string: number;
  readonly fret: number;
  readonly pitch: number;
}

/** Every place on frets `from` to `to` that sounds one of these pitch classes. */
export const spotsOf = (
  classes: ReadonlyArray<number>,
  tuning: ReadonlyArray<string>,
  from = 2,
  to = 12,
): ReadonlyArray<Spot> =>
  tuningPitches(tuning).flatMap((open, at) =>
    Array.from({ length: to - from + 1 }, (_, step) => from + step).flatMap((fret) =>
      classes.includes(classOf(open + fret)) ? [{ string: at + 1, fret, pitch: open + fret }] : [],
    ),
  );

/**
 * The shortest hop on the neck from a pitch class to another, frets 2 to 12: a step along a string counts one a fret
 * and across strings a little more; of equal hops, the one nearer the 7th fret.
 */
export const nearestSpots = (
  from: number,
  to: number,
  tuning: ReadonlyArray<string>,
): { readonly from: Spot; readonly to: Spot } | undefined => {
  const cost = (a: Spot, b: Spot) =>
    Math.abs(a.fret - b.fret) +
    1.5 * Math.abs(a.string - b.string) +
    0.01 * (Math.abs(a.fret - 7) + Math.abs(b.fret - 7));
  const ends = spotsOf([to], tuning);
  const pairs = spotsOf([from], tuning).flatMap((a) =>
    ends.map((b) => ({ from: a, to: b, cost: cost(a, b) })),
  );

  return pairs.reduce<(typeof pairs)[number] | undefined>(
    (best, pair) => (best === undefined || pair.cost < best.cost ? pair : best),
    undefined,
  );
};

/** One sounding note, with the chord in effect where it plays. */
export interface Played {
  /** The beat's number across the score, from 0. */
  readonly index: number;
  /** The measure's number, from 0. */
  readonly measure: number;
  readonly note: Note;
  readonly pitch: number;
  readonly chord: Chord | undefined;
  /** The degree over the chord. */
  readonly degree: string | undefined;
  readonly role: Role | undefined;
}

/** One beat: how long it lasts (in whole notes), the chord in effect and whether this beat names it, and its notes. */
export interface Moment {
  readonly index: number;
  readonly measure: number;
  readonly length: number;
  readonly chord: Chord | undefined;
  /** The chord symbol this beat writes, if it does. */
  readonly written: string | undefined;
  readonly notes: ReadonlyArray<Played>;
}

const read = (symbol: string | undefined) => {
  try {
    return symbol === undefined || symbol === "-" ? undefined : chordNamed(symbol);
  } catch {
    return undefined;
  }
};

/**
 * Every beat of a score with its notes against the chord in effect: the last chord marker, or else the chord the
 * beat's own notes spell, as the tab's `notes` callback sees it.
 */
export const momentsOf = (score: Score, tuning: ReadonlyArray<string>): ReadonlyArray<Moment> => {
  const open = tuningPitches(tuning);
  let named: Chord | undefined;
  let index = 0;

  return score.measures.flatMap(({ beats }, measure) =>
    beats.map((beat): Moment => {
      if (beat.chord !== undefined) {
        named = read(beat.chord);
      }
      const sounding = beat.notes.flatMap((note) => {
        const pitch = soundOf(open, note.string, note.fret);

        return pitch === undefined ? [] : [{ note, pitch }];
      });
      const chord = named ?? chordOf(sounding.map(({ pitch }) => pitch));
      const here = index++;

      return {
        index: here,
        measure,
        length: lengthOf(beat),
        chord,
        written: beat.chord,
        notes: sounding.map(({ note, pitch }) => ({
          index: here,
          measure,
          note,
          pitch,
          chord,
          degree: chord && degreeLabel(pitch, chord),
          role: chord && roleOf(pitch, chord),
        })),
      };
    }),
  );
};

/** The line a score plays: each beat's highest note, so a grip counts once. */
export const lineOf = (moments: ReadonlyArray<Moment>): ReadonlyArray<Played> =>
  moments.flatMap(({ notes }) => {
    const top = notes.reduce<Played | undefined>(
      (best, each) => (best === undefined || each.pitch > best.pitch ? each : best),
      undefined,
    );

    return top ? [top] : [];
  });

const INTERVALS = [
  "unison",
  "minor 2nd",
  "major 2nd",
  "minor 3rd",
  "major 3rd",
  "perfect 4th",
  "tritone",
  "perfect 5th",
  "minor 6th",
  "major 6th",
  "minor 7th",
  "major 7th",
  "octave",
] as const;

/** The step from one pitch to another in words: "up a minor 3rd", "down a perfect 4th", "repeated". */
export const intervalName = (from: number, to: number): string => {
  const steps = Math.abs(to - from);

  if (steps === 0) {
    return "repeated";
  }
  const name = INTERVALS[steps];

  return `${to > from ? "up" : "down"} ${name === undefined ? `${steps} semitones` : `a ${name}`}`;
};

const SHORT = [
  "P1",
  "m2",
  "M2",
  "m3",
  "M3",
  "P4",
  "TT",
  "P5",
  "m6",
  "M6",
  "m7",
  "M7",
  "P8",
] as const;

/** The step from one pitch to another, short: "up a M3", "down a P5", "repeated". */
export const stepName = (from: number, to: number): string => {
  const steps = Math.abs(to - from);

  return steps === 0
    ? "repeated"
    : `${to > from ? "up" : "down"} a ${SHORT[steps] ?? `${steps} semitones`}`;
};

/** A chord tone as people name it against its chord: "root", "3rd", "5th", "7th". */
export const toneName = (pitch: number, chord: Chord): string => {
  const semitones = semitonesOf(pitch, chord);

  return semitones === 0 ? "root" : semitones <= 4 ? "3rd" : semitones <= 8 ? "5th" : "7th";
};

const ROLES = { tone: "chord tone", tension: "tension", outside: "outside" } as const;

/**
 * One line on a picked note, between the notes either side of it in the line: "A3 · 5 of Bm11 · chord tone · → C#4, up
 * a M3 · from D3, up a P5".
 */
export const captionOf = (
  played: Played,
  before: Played | undefined,
  after: Played | undefined,
  symbol: (chord: Chord) => string = (chord) => chord.name,
): string => {
  const name = (each: Played) =>
    nameOf(each.pitch, { flats: each.chord !== undefined && flatsOf(each.chord) });
  const approach = approachOf(played, after, symbol)?.text;

  return [
    name(played),
    played.chord && played.degree ? `${played.degree} of ${symbol(played.chord)}` : undefined,
    played.role ? ROLES[played.role] : undefined,
    approach,
    after ? `→ ${name(after)}, ${stepName(played.pitch, after.pitch)}` : undefined,
    before ? `from ${name(before)}, ${stepName(before.pitch, played.pitch)}` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
};

/**
 * What a note leads to when it is outside and a half step from the chord tone that follows: the tone it approaches, as
 * "3rd", and the sentence "chromatic approach into the 3rd of Em11".
 */
export const approachOf = (
  here: Played,
  next: Played | undefined,
  symbol: (chord: Chord) => string = (chord) => chord.name,
): { readonly target: string; readonly text: string } | undefined => {
  if (
    here.role !== "outside" ||
    !next?.chord ||
    next.role !== "tone" ||
    Math.abs(next.pitch - here.pitch) !== 1
  ) {
    return undefined;
  }
  const target = toneName(next.pitch, next.chord);

  return { target, text: `chromatic approach into the ${target} of ${symbol(next.chord)}` };
};

/** A run of the line that spells one triad. */
export interface TriadGroup {
  /** The line's notes it covers, first to last, both included. */
  readonly from: number;
  readonly to: number;
  /** "E", "Em", "Eaug", "Edim". */
  readonly triad: string;
  /** "E triad over D → 9 · #11 · 13". */
  readonly label: string;
  /** What the triad's notes are over the chord where it starts: ["9", "#11", "13"]. */
  readonly degrees: ReadonlyArray<string>;
}

const TRIADS = [
  { suffix: "", steps: [0, 4, 7] },
  { suffix: "m", steps: [0, 3, 7] },
  { suffix: "aug", steps: [0, 4, 8] },
  { suffix: "dim", steps: [0, 3, 6] },
] as const;

/** The triad three pitch classes spell, rooted on the one played first. */
const triadOf = (classes: ReadonlyArray<number>) => {
  for (const root of classes) {
    for (const { suffix, steps } of TRIADS) {
      if (steps.every((s) => classes.includes(classOf(root + s)))) {
        return { root, suffix, tones: steps.map((s) => classOf(root + s)) };
      }
    }
  }

  return undefined;
};

/**
 * Runs of three or more notes in a row that spell a major, minor, augmented or diminished triad, each labelled with what
 * the triad implies over the chord where it starts. A run is as long as it keeps to the triad's three notes.
 */
export const triadGroups = (
  line: ReadonlyArray<Played>,
  symbol: (chord: Chord) => string = (chord) => chord.name,
): ReadonlyArray<TriadGroup> => {
  const pcs = line.map(({ pitch }) => classOf(pitch));
  const groups: Array<TriadGroup> = [];
  let start = 0;

  while (start < line.length) {
    const classes = new Set<number>();
    let end = start;

    // Takes notes for as long as the run keeps to three pitch classes.
    for (
      let pc = pcs[end];
      pc !== undefined && (classes.has(pc) || classes.size < 3);
      pc = pcs[end]
    ) {
      classes.add(pc);
      end++;
    }
    const [first] = line.slice(start, end);
    const chord = first?.chord;
    const triad = classes.size === 3 && end - start >= 3 ? triadOf([...classes]) : undefined;

    if (!triad) {
      start++;
      continue;
    }
    const name = `${nameOf(triad.root, { octave: false, flats: chord ? flatsOf(chord) : false })}${triad.suffix}`;
    const degrees = chord
      ? triad.tones.map((pc) => degreeName(classOf(pc - chord.root), chord))
      : [];
    const implied = chord ? ` over ${symbol(chord)} → ${degrees.join(" · ")}` : "";

    groups.push({
      from: start,
      to: end - 1,
      triad: name,
      label: `${name} triad${implied}`,
      degrees,
    });
    start = end;
  }

  return groups;
};

/** Other places to play a note: frets 2 to 12, not the top string, no open strings, nearest the hand first. */
export const alternativesOf = (
  played: Played,
  tuning: ReadonlyArray<string>,
  count = 3,
): ReadonlyArray<Fretted> => {
  const here = {
    string: played.note.string,
    fret: played.note.fret === "x" ? 0 : played.note.fret,
  };

  return fingerings([played.pitch], tuningPitches(tuning), { frets: 12 })
    .flatMap((each) => each)
    .filter(
      (spot) =>
        spot.string !== 1 &&
        spot.fret >= 2 &&
        !(spot.string === here.string && spot.fret === here.fret),
    )
    .toSorted((a, b) => distanceOf([here], [a]) - distanceOf([here], [b]))
    .slice(0, count);
};
