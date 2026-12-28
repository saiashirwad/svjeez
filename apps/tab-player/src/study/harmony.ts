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

/** A chord's tones as semitones over its root. */
const stepsOf = (chord: Chord) => new Set(chord.tones.map((pc) => classOf(pc - chord.root)));

/** The semitones of a chord's 7th: a minor or major 7th, or the diminished 7th a stack of minor thirds ends on. */
const seventhOf = (steps: ReadonlySet<number>) =>
  [10, 11].find((step) => steps.has(step)) ??
  (steps.has(3) && steps.has(6) && steps.has(9) ? 9 : undefined);

/**
 * The name of a note a number of semitones over a chord's root, as the chord calls it: "R", "b9", "9", "#9", "3",
 * "11", "#11", "5", "b13", "13", "b7", "7". A chord with no 7th or extensions keeps the plain names: "b2", "4", "b5".
 */
export const degreeName = (semitones: number, chord: Chord): string => {
  const tones = stepsOf(chord);
  const seventh = seventhOf(tones);
  // With a 7th or extensions, the 2nd, 4th and 6th are the 9th, 11th and 13th.
  const extended = chord.tensions.length > 0 || seventh !== undefined;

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
      return seventh === 9 ? "bb7" : extended && !tones.has(9) ? "13" : "6";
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

/**
 * Every scale the study view knows, the common ones first: the one catalogue that chords are matched against, and the
 * order that breaks a tie between scales that fit equally.
 */
export const SCALES: ReadonlyArray<Scale> = [
  { name: "Ionian", steps: [0, 2, 4, 5, 7, 9, 11] },
  { name: "Mixolydian", steps: [0, 2, 4, 5, 7, 9, 10] },
  { name: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10] },
  { name: "Aeolian", steps: [0, 2, 3, 5, 7, 8, 10] },
  { name: "Lydian", steps: [0, 2, 4, 6, 7, 9, 11] },
  { name: "Phrygian", steps: [0, 1, 3, 5, 7, 8, 10] },
  { name: "Locrian", steps: [0, 1, 3, 5, 6, 8, 10] },
  { name: "melodic minor", steps: [0, 2, 3, 5, 7, 9, 11] },
  { name: "Lydian dominant", steps: [0, 2, 4, 6, 7, 9, 10] },
  { name: "altered", steps: [0, 1, 3, 4, 6, 8, 10] },
  { name: "harmonic minor", steps: [0, 2, 3, 5, 7, 8, 11] },
  { name: "Locrian natural 2", steps: [0, 2, 3, 5, 6, 8, 10] },
  { name: "Dorian b2", steps: [0, 1, 3, 5, 7, 9, 10] },
  { name: "Lydian augmented", steps: [0, 2, 4, 6, 8, 9, 11] },
  { name: "Mixolydian b6", steps: [0, 2, 4, 5, 7, 8, 10] },
  { name: "half-whole diminished", steps: [0, 1, 3, 4, 6, 7, 9, 10] },
  { name: "whole-half diminished", steps: [0, 2, 3, 5, 6, 8, 9, 11] },
  { name: "whole tone", steps: [0, 2, 4, 6, 8, 10] },
];

/** A scale that fits a chord, and whether the line being played needs it. */
export interface Candidate extends Scale {
  /** A note the line plays that no other candidate has. */
  readonly implied: boolean;
}

/** The most scales offered over a chord. */
const MOST = 4;

/**
 * The scales that fit a chord, the one to play first first: those rooted on the chord's root that hold every pitch
 * class its symbol names (a dominant may leave out its 5th, the tone it alters), most of the notes played over it
 * first, a tie going to the earlier in the catalogue. A candidate that is the only one with some note of the line is
 * marked as implied by it.
 */
export const scalesOf = (
  chord: Chord,
  played: ReadonlyArray<{ readonly pitch: number; readonly weight: number }> = [],
): ReadonlyArray<Candidate> => {
  const tones = stepsOf(chord);
  const dominant = tones.has(4) && tones.has(10);
  const named = [
    ...new Set([...tones, ...chord.tensions.map((pc) => classOf(pc - chord.root))]),
  ].filter((step) => !(dominant && step === 7));
  const fits = SCALES.filter(({ steps }) => named.every((step) => steps.includes(step)));
  const heard = played.map(({ pitch, weight }) => ({ step: classOf(pitch - chord.root), weight }));
  const score = (scale: Scale) =>
    heard.reduce((sum, { step, weight }) => (scale.steps.includes(step) ? sum + weight : sum), 0);

  return fits
    .map((scale, order) => ({ scale, order, score: score(scale) }))
    .toSorted((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, MOST)
    .map(({ scale }) => ({
      ...scale,
      implied:
        fits.length > 1 &&
        heard.some(
          ({ step }) =>
            scale.steps.includes(step) &&
            fits.every((other) => other === scale || !other.steps.includes(step)),
        ),
    }));
};

/** Whether a chord is written with flats: its root is, or it is F, whose key is. */
export const flatsOf = (chord: Chord): boolean => /^[A-G]b/.test(chord.name) || chord.root === 5;

/** How a pitch stands against a chord. */
export const roleOf = (pitch: number, chord: Chord): Role => {
  const pc = classOf(pitch);

  if (pc === chord.bass || chord.tones.includes(pc)) {
    return "tone";
  }

  return chord.tensions.includes(pc) ||
    scalesOf(chord).some(({ steps }) => steps.includes(semitonesOf(pitch, chord)))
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
export const guideTonesOf = (chord: Chord) => {
  const seventh = seventhOf(stepsOf(chord));

  return {
    third: chord.tones.find((pc) => [3, 4].includes(semitonesOf(pc, chord))),
    seventh: chord.tones.find((pc) => semitonesOf(pc, chord) === seventh),
  };
};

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

/** What a picked note is, in parts: its name, degree and function over its chord, and where it goes and came from. */
export interface Reading {
  readonly name: string;
  readonly degree: string | undefined;
  /** The chord's symbol. */
  readonly chord: string | undefined;
  /** "chord tone", "tension" or "outside". */
  readonly role: string | undefined;
  readonly roleKind: Role | undefined;
  /** "chromatic approach into the 3rd of Em11". */
  readonly approach: string | undefined;
  readonly next: { readonly name: string; readonly step: string } | undefined;
  readonly from: { readonly name: string; readonly step: string } | undefined;
}

/** A picked note between the notes either side of it in the line, in parts. */
export const readingOf = (
  played: Played,
  before: Played | undefined,
  after: Played | undefined,
  symbol: (chord: Chord) => string = (chord) => chord.name,
): Reading => {
  const name = (each: Played) =>
    nameOf(each.pitch, { flats: each.chord !== undefined && flatsOf(each.chord) });

  return {
    name: name(played),
    degree: played.degree,
    chord: played.chord && symbol(played.chord),
    role: played.role && ROLES[played.role],
    roleKind: played.role,
    approach: approachOf(played, after, symbol)?.text,
    next: after && { name: name(after), step: stepName(played.pitch, after.pitch) },
    from: before && { name: name(before), step: stepName(before.pitch, played.pitch) },
  };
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

/**
 * The triad three pitch classes spell, rooted on the first played that makes a stack of thirds: a major or minor 3rd,
 * then a diminished, perfect or augmented 5th.
 */
const triadOf = (classes: ReadonlyArray<number>) => {
  for (const root of classes) {
    const above = classes.map((pc) => classOf(pc - root));
    const third = above.find((step) => step === 3 || step === 4);
    const fifth = above.find((step) => step >= 6 && step <= 8);
    const suffix =
      fifth === 7
        ? third === 4
          ? ""
          : "m"
        : third === 3 && fifth === 6
          ? "dim"
          : third === 4 && fifth === 8
            ? "aug"
            : undefined;

    if (third !== undefined && fifth !== undefined && suffix !== undefined) {
      return { root, suffix, tones: [root, classOf(root + third), classOf(root + fifth)] };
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
