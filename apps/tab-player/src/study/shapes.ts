/**
 * The hand's positions along a line: where the index finger sits (fret p, one finger a fret, so p..p+3 are fingers 1 to 4)
 * for each note, chosen so the hand moves as little as it can. A run of notes in one position is a shape. Everything is
 * read from the notes' string and fret, so it holds for any piece. Pure.
 */
import { classOf, nameOf } from "@svjeez/tab";
import { flatsOf, triadGroups } from "./harmony.ts";
import type { Played } from "./harmony.ts";

/** One position of the hand, and the notes played in it. */
export interface Shape {
  /** The fret the index finger is on. */
  readonly position: number;
  /** The notes it plays, as indices into the line given. */
  readonly notes: ReadonlyArray<number>;
  /** The first and last beat (across the piece) it plays. */
  readonly beats: { readonly first: number; readonly last: number };
  /** The strings it uses, and the frets its fretted notes reach. */
  readonly strings: { readonly min: number; readonly max: number };
  readonly frets: { readonly min: number; readonly max: number };
  /** The finger of each of its notes, in order: 1 to 4, and 0 for an open string. */
  readonly fingers: ReadonlyArray<number>;
  /** How many of its notes stretch a fret past the four fingers. */
  readonly stretches: number;
  /** "C#m triad" when the notes spell one, else their degrees: "R 9 3". */
  readonly label: string;
  /** How far the hand moved to get here from the shape before, in frets (negative is down); 0 for the first. */
  readonly shift: number;
  /** The finger that slides from the shape before into this one, when it stays on its string. */
  readonly guide: number | undefined;
}

/** Roman numerals for positions, as classical guitar writes them. */
const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export const romanOf = (position: number) => NUMERALS[position - 1] ?? String(position);

/**
 * What a choice costs, most important first: notes out of reach, shifts, stretches, frets shifted, and a tie-break.
 * Stretches come before the distance so that two runs aren't pulled toward each other by stretching their ends.
 */
type Cost = readonly [
  reach: number,
  shifts: number,
  stretches: number,
  distance: number,
  tie: number,
];

const ZERO: Cost = [0, 0, 0, 0, 0];

const plus = (a: Cost, b: Cost): Cost => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
  a[3] + b[3],
  a[4] + b[4],
];

const less = (a: Cost, b: Cost) => {
  const at = a.findIndex((value, i) => value !== b[i]);

  return at !== -1 && (a[at] ?? 0) < (b[at] ?? 0);
};

/** The finger a fret falls under with the index finger on a position: 1 to 4, a fret past either end held by that end's finger. */
const fingerOf = (fret: number, position: number) => Math.min(4, Math.max(1, fret - position + 1));

const reaches = (fret: number, position: number) => fret >= position - 1 && fret <= position + 4;

const stretches = (fret: number, position: number) =>
  fret === position - 1 || fret === position + 4;

/** What a position costs for the notes of one beat. The tie-break puts the index finger on the lowest note it can. */
const holding = (frets: ReadonlyArray<number>, position: number): Cost =>
  frets.reduce<Cost>(
    (cost, fret) =>
      plus(cost, [
        reaches(fret, position) ? 0 : 1,
        0,
        stretches(fret, position) ? 1 : 0,
        0,
        fret >= position ? fret - position : 10,
      ]),
    ZERO,
  );

/** The label of a shape's notes: the triad they spell, else their degrees from the root up. */
const labelOf = (played: ReadonlyArray<Played>) => {
  const [triad] = triadGroups(played);

  if (triad && triad.from === 0 && triad.to === played.length - 1) {
    return `${triad.triad} triad`;
  }
  const degrees = new Map<string, number>();

  for (const { degree, pitch, chord } of played) {
    degrees.set(
      degree ?? nameOf(classOf(pitch), { octave: false, flats: chord ? flatsOf(chord) : false }),
      chord ? classOf(pitch - chord.root) : classOf(pitch),
    );
  }

  return [...degrees.entries()]
    .toSorted((a, b) => a[1] - b[1])
    .map(([name]) => name)
    .join(" ");
};

/**
 * The positions a line is played in. A dynamic program chooses a position for every beat, minimising in order the
 * shifts, the stretches (a note a fret under the first finger or over the fourth) and the frets shifted; a run in one
 * position is a shape. Open strings and rests take the shape around them. A guide-finger shift is one that stays on its
 * string with the same finger.
 *
 * The line is every note in order, a beat's notes together: they share a position.
 */
export const shapesOf = (line: ReadonlyArray<Played>): ReadonlyArray<Shape> => {
  const fret = (at: number) => {
    const value = line[at]?.note.fret;

    return typeof value === "number" && value > 0 ? value : undefined;
  };
  // The beats that need the hand: each one's fretted notes.
  const beats: Array<{ frets: ReadonlyArray<number>; notes: Array<number> }> = [];

  for (const [at, { index }] of line.entries()) {
    const last = beats.at(-1);

    if (last && line[last.notes[0] ?? 0]?.index === index) {
      last.notes.push(at);
      last.frets = [...last.frets, ...(fret(at) === undefined ? [] : [fret(at) ?? 0])];
    } else {
      beats.push({ frets: fret(at) === undefined ? [] : [fret(at) ?? 0], notes: [at] });
    }
  }
  const held = beats.filter(({ frets }) => frets.length > 0);

  if (held.length === 0) {
    return [];
  }
  const top = Math.max(1, ...held.flatMap(({ frets }) => frets)) + 1;
  const positions = Array.from({ length: top }, (_, i) => i + 1);
  // best[g][p]: the cheapest way to play beats 0..g with beat g in position p, and where it came from.
  const best: Array<Array<{ cost: Cost; from: number }>> = [];

  for (const [g, { frets }] of held.entries()) {
    best.push(
      positions.map((p) => {
        const own = holding(frets, p);
        const before = best[g - 1];

        if (!before) {
          return { cost: own, from: 0 };
        }
        const choices = positions.map((q) => {
          const moved = p === q ? ZERO : ([0, 1, 0, Math.abs(p - q), 0] as const);

          return { cost: plus(plus(before[q - 1]?.cost ?? ZERO, moved), own), from: q };
        });

        return choices.reduce((a, b) => (less(b.cost, a.cost) ? b : a));
      }),
    );
  }
  const final = best.at(-1) ?? [];
  let position = positions.reduce((a, b) =>
    less(final[b - 1]?.cost ?? ZERO, final[a - 1]?.cost ?? ZERO) ? b : a,
  );
  const chosen: Array<number> = [];

  for (let g = held.length - 1; g >= 0; g--) {
    chosen[g] = position;
    position = best[g]?.[position - 1]?.from ?? position;
  }
  // Runs of one position are shapes; notes between held beats (open strings, rests) go with the beat before, the first with the first.
  const runs: Array<{ position: number; notes: Array<number> }> = [];
  let heldAt = -1;

  for (const [at, { index }] of line.entries()) {
    const own = held.findIndex(({ notes }) => line[notes[0] ?? 0]?.index === index);
    heldAt = own === -1 ? Math.max(heldAt, 0) : own;
    const p = chosen[heldAt] ?? 1;
    const run = runs.at(-1);

    if (run && run.position === p) {
      run.notes.push(at);
    } else {
      runs.push({ position: p, notes: [at] });
    }
  }

  return runs.map(({ position: p, notes }, at): Shape => {
    const played = notes.flatMap((i) => (line[i] ? [line[i]] : []));
    const frets = notes.flatMap((i) => fret(i) ?? []);
    const strings = played.map(({ note }) => note.string);
    const fingers = notes.map((i) => {
      const f = fret(i);

      return f === undefined ? 0 : fingerOf(f, p);
    });
    const [before, now] = [runs[at - 1], notes[0]];
    const out = before?.notes.findLast((i) => fret(i) !== undefined);
    const into = notes.find((i) => fret(i) !== undefined);
    const outFinger = out === undefined ? 0 : fingerOf(fret(out) ?? 0, before?.position ?? p);
    const intoFinger = into === undefined ? 0 : fingerOf(fret(into) ?? 0, p);
    const guided =
      out !== undefined &&
      into !== undefined &&
      line[out]?.note.string === line[into]?.note.string &&
      outFinger === intoFinger;

    return {
      position: p,
      notes,
      beats: { first: line[now ?? 0]?.index ?? 0, last: line[notes.at(-1) ?? 0]?.index ?? 0 },
      strings: { min: Math.min(...strings), max: Math.max(...strings) },
      frets: { min: Math.min(p, ...frets), max: Math.max(p, ...frets) },
      fingers,
      stretches: frets.filter((f) => stretches(f, p)).length,
      label: labelOf(played),
      shift: before ? p - before.position : 0,
      guide: guided ? intoFinger : undefined,
    };
  });
};

/** The shape playing at a beat across the piece: the last that has begun, or the first. */
export const shapeAt = (shapes: ReadonlyArray<Shape>, beat: number) =>
  Math.max(
    0,
    shapes.findLastIndex(({ beats }) => beats.first <= beat),
  );
