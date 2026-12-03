import type { Grid } from "./song.ts";

/**
 * How far off an exact off-beat eighth a note may be, in beats, and still be one: it covers a strummed chord's spread
 * but leaves sixteenths and triplets alone.
 */
const TOLERANCE = 0.06;

/**
 * A position in beats, with its off-beat eighths (half a beat past a beat) delayed. `amount` 0 is straight, 0.67 sits
 * the off-beat at the third triplet (two thirds of the beat), 1 at three quarters. Everything else stays where it is.
 */
export const swingBeat = (beat: number, amount: number): number =>
  Math.abs(beat - Math.floor(beat) - 0.5) < TOLERANCE ? beat + amount * 0.25 : beat;

/**
 * A time on the player's clock with its off-beat eighths delayed, measuring beats from the start of the measure it is
 * in. The tab's cursor is not moved: it keeps drawing the straight grid, so a swung note sounds a little after the
 * cursor passes it.
 */
export const swingTime = (grid: Grid, time: number, amount: number): number => {
  if (amount === 0) {
    return time;
  }
  const measure = grid.measures.find(({ start, end }) => start <= time && time < end);
  const start = measure?.start ?? 0;
  const beat = (time - start) / grid.quarter;

  return start + swingBeat(beat, amount) * grid.quarter;
};
