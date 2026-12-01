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
