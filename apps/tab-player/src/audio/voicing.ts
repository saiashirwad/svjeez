import { classOf } from "@svjeez/tab";

/** The lowest note a pad voicing starts on is between these, so chords sit around C4 to C5. */
const LOW = 55;
const CENTER = 64;

/** Every close-position voicing of the pitch classes `tones` that starts between G3 and F#4, lowest note first. */
export const voicings = (tones: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<number>> => {
  const classes = [...new Set(tones.map(classOf))];

  return classes.map((start) => {
    const lowest = LOW + classOf(start - LOW);
    const above = classes
      .filter((pc) => pc !== start)
      .sort((a, b) => classOf(a - start) - classOf(b - start));

    return [lowest, ...above.map((pc) => lowest + classOf(pc - start))];
  });
};

/** The sum of each note's distance to the nearest note of `other`. */
const reach = (notes: ReadonlyArray<number>, other: ReadonlyArray<number>) =>
  notes.reduce((sum, pitch) => sum + Math.min(...other.map((p) => Math.abs(p - pitch))), 0);

/** How far a voicing's notes move to reach another: each note's distance to the nearest note of the other, both ways. */
export const voiceLeading = (from: ReadonlyArray<number>, to: ReadonlyArray<number>): number =>
  reach(from, to) + reach(to, from);

const middle = (pitches: ReadonlyArray<number>) =>
  pitches.reduce((sum, pitch) => sum + pitch, 0) / pitches.length;

/**
 * The inversion of a chord to play after `previous`: the one that moves least, with a pull toward the middle of the
 * keyboard so a progression doesn't creep up or down. With nothing before it, the one nearest the middle.
 */
export const nearestVoicing = (
  tones: ReadonlyArray<number>,
  previous: ReadonlyArray<number> | undefined,
): ReadonlyArray<number> => {
  const cost = (voicing: ReadonlyArray<number>) =>
    (previous === undefined ? 0 : voiceLeading(previous, voicing)) +
    Math.abs(middle(voicing) - CENTER) * (previous === undefined ? 1 : 0.25);

  const [first = [], ...rest] = voicings(tones);

  return rest.reduce((best, candidate) => (cost(candidate) < cost(best) ? candidate : best), first);
};

/**
 * The chord's third, fifth, seventh and ninth as pitch classes: what a rootless voicing is made of. A symbol with
 * tensions (Dmaj7#11, Bm11, A7#9b13) keeps its third and seventh and swaps the ninth and fifth for its own tensions,
 * lowest first from the third.
 */
export const shellOf = (chord: {
  readonly root: number;
  readonly tones: ReadonlyArray<number>;
  readonly tensions?: ReadonlyArray<number>;
}): ReadonlyArray<number> => {
  const has = (interval: number) => chord.tones.includes(classOf(chord.root + interval));
  const third = [4, 3, 5, 2].find(has) ?? 4;
  const fifth = [7, 6, 8].find(has) ?? 7;
  // A sixth chord has no seventh: its sixth stands in. A triad takes the seventh that goes with its third.
  const seventh = [11, 10, 9].find(has) ?? (third === 3 ? 10 : 11);

  const colors = [...new Set((chord.tensions ?? []).map((pc) => classOf(pc - chord.root)))].filter(
    (interval) => interval !== third && interval !== seventh,
  );

  if (colors.length > 0) {
    const altered = colors.some((interval) => interval === 6 || interval === 8);
    const picked = [third, seventh, ...colors, ...(altered ? [] : [fifth])].slice(0, 4);

    // An altered fifth stands in for the fifth, and a ninth fills the place it leaves.
    if (picked.length < 4 && !picked.includes(2)) {
      picked.push(2);
    }

    return picked
      .toSorted((a, b) => classOf(a - third) - classOf(b - third))
      .map((interval) => classOf(chord.root + interval));
  }

  return [third, fifth, seventh, 2].map((interval) => classOf(chord.root + interval));
};

/** The comping register: a rootless voicing's notes stay between these. */
const COMP_LOW = 52;
const COMP_HIGH = 74;
const COMP_CENTER = 62;

/**
 * Every drop-2 voicing of a chord's third, fifth, seventh and ninth: a close stack in each of its four inversions with
 * the second note from the top dropped an octave, placed in the comping register. Lowest note first.
 */
export const rootlessVoicings = (chord: {
  readonly root: number;
  readonly tones: ReadonlyArray<number>;
  readonly tensions?: ReadonlyArray<number>;
}): ReadonlyArray<ReadonlyArray<number>> => {
  const shell = shellOf(chord);
  const found: Array<ReadonlyArray<number>> = [];

  for (let turn = 0; turn < shell.length; turn++) {
    const order = [...shell.slice(turn), ...shell.slice(0, turn)];
    const [first = 0, ...rest] = order;
    const base = COMP_LOW + classOf(first - COMP_LOW);
    const close = [base, ...rest.map((pc) => base + 1 + classOf(pc - base - 1))];
    const drop = close.length - 2;
    const dropped = close
      .map((pitch, index) => (index === drop ? pitch - 12 : pitch))
      .toSorted((a, b) => a - b);

    for (const shift of [-12, 0, 12]) {
      const placed = dropped.map((pitch) => pitch + shift);

      if (Math.min(...placed) >= COMP_LOW - 4 && Math.max(...placed) <= COMP_HIGH) {
        found.push(placed);
      }
    }
  }

  return found;
};

/** The drop-2 voicing of a chord that moves least from `previous`, with a pull toward the middle of the register. */
export const nearestRootless = (
  chord: {
    readonly root: number;
    readonly tones: ReadonlyArray<number>;
    readonly tensions?: ReadonlyArray<number>;
  },
  previous: ReadonlyArray<number> | undefined,
): ReadonlyArray<number> => {
  const cost = (voicing: ReadonlyArray<number>) =>
    (previous === undefined ? 0 : voiceLeading(previous, voicing)) +
    Math.abs(middle(voicing) - COMP_CENTER) * (previous === undefined ? 1 : 0.4);
  const [first = [], ...rest] = rootlessVoicings(chord);

  return rest.reduce((best, candidate) => (cost(candidate) < cost(best) ? candidate : best), first);
};
