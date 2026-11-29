import { classOf } from "./theory.ts";
import type { Pitch } from "./theory.ts";

/** A pitch placed on the neck. */
export interface Fretted {
  readonly string: number;
  readonly fret: number;
}

export interface FretOptions {
  /** The highest fret to use. Default 24. */
  readonly frets?: number;
  /** The most frets a hand may stretch across, open strings aside. Default 4, so frets 5 to 8 fit. */
  readonly span?: number;
}

/** How far apart a fingering's fretted notes lie, open strings aside. */
const stretchOf = (frets: ReadonlyArray<number>) => {
  const fretted = frets.filter((f) => f > 0);

  return fretted.length === 0 ? 0 : Math.max(...fretted) - Math.min(...fretted);
};

const averageOf = (values: ReadonlyArray<number>) =>
  values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;

/**
 * Every way to play these pitches together, one string each, easiest first: least stretch, then lowest on the neck.
 * Pitches out of every string's reach give no fingerings.
 */
export const fingerings = (
  pitches: ReadonlyArray<Pitch>,
  open: ReadonlyArray<Pitch>,
  { frets = 24, span = 4 }: FretOptions = {},
): ReadonlyArray<ReadonlyArray<Fretted>> => {
  const found: Array<ReadonlyArray<Fretted>> = [];
  const order = [...pitches].sort((a, b) => b - a);

  const place = (i: number, chosen: ReadonlyArray<Fretted>) => {
    if (found.length >= 400) {
      return;
    }
    const pitch = order[i];

    if (pitch === undefined) {
      found.push(chosen);

      return;
    }
    for (const [s, base] of open.entries()) {
      const fret = pitch - base;
      const string = s + 1;

      if (fret < 0 || fret > frets || chosen.some((c) => c.string === string)) {
        continue;
      }
      const next = [...chosen, { string, fret }];

      if (stretchOf(next.map((n) => n.fret)) <= span) {
        place(i + 1, next);
      }
    }
  };

  place(0, []);

  return found
    .map((fingering) => [...fingering].sort((a, b) => a.string - b.string))
    .sort(
      (a, b) =>
        stretchOf(a.map((n) => n.fret)) - stretchOf(b.map((n) => n.fret)) ||
        averageOf(a.map((n) => n.fret)) - averageOf(b.map((n) => n.fret)),
    );
};

/** How far a hand moves from one fingering to another: the shift in position plus the strings that change. */
export const distanceOf = (from: ReadonlyArray<Fretted>, to: ReadonlyArray<Fretted>): number => {
  const where = (f: ReadonlyArray<Fretted>) =>
    averageOf(f.flatMap((n) => (n.fret > 0 ? [n.fret] : [])));
  const moved = to.filter((n) => !from.some((m) => m.string === n.string)).length;

  return Math.abs(where(from) - where(to)) + 0.5 * moved;
};

/**
 * Chord voicings over a bass note: the bass on some string, and above it, on higher strings, each of `classes` in
 * whatever octave fits a hand-sized window of frets. Each voicing holds every class at least once, with no string
 * used twice and no note below the bass; open strings count when their pitch class belongs. Fullest first.
 */
export const voicings = (
  bass: Pitch,
  classes: ReadonlyArray<number>,
  open: ReadonlyArray<Pitch>,
  { frets = 24, span = 4 }: FretOptions = {},
): ReadonlyArray<ReadonlyArray<Fretted>> => {
  const wanted = new Set(classes.map(classOf));
  const found: Array<ReadonlyArray<Fretted>> = [];
  for (const [s, base] of open.entries()) {
    const bassFret = bass - base;

    if (bassFret < 0 || bassFret > frets) {
      continue;
    }
    const lowest = bassFret === 0 ? 0 : Math.max(1, bassFret - span);

    for (
      let start = lowest;
      start <= Math.max(lowest, bassFret === 0 ? frets - span : bassFret);
      start++
    ) {
      if (bassFret > 0 && (bassFret < start || bassFret > start + span)) {
        continue;
      }
      // The strings above the bass string, highest-numbered (lowest-pitched) first.
      const above = Array.from({ length: s }, (_, i) => s - i);
      const fill = (i: number, chosen: ReadonlyArray<Fretted>) => {
        if (found.length >= 2000) {
          return;
        }
        const string = above[i];

        if (string === undefined) {
          const covered = new Set(chosen.map((n) => classOf((open[n.string - 1] ?? 0) + n.fret)));

          if ([...wanted].every((c) => covered.has(c))) {
            found.push(chosen);
          }

          return;
        }
        const base = open[string - 1] ?? 0;
        const options = [0, ...Array.from({ length: span + 1 }, (_, k) => start + k)].filter(
          (f, k, all) =>
            all.indexOf(f) === k && f <= frets && wanted.has(classOf(base + f)) && base + f > bass,
        );

        for (const fret of options) {
          fill(i + 1, [...chosen, { string, fret }]);
        }
        fill(i + 1, chosen);
      };

      fill(1, [{ string: s + 1, fret: bassFret }]);
    }
  }

  return found.sort((a, b) => b.length - a.length);
};

/** The fingering of these pitches closest to `near`, so a change keeps the hand where it was. */
export const fingeringNear = (
  pitches: ReadonlyArray<Pitch>,
  open: ReadonlyArray<Pitch>,
  near: ReadonlyArray<Fretted>,
  options?: FretOptions,
): ReadonlyArray<Fretted> | undefined =>
  fingerings(pitches, open, options).reduce<ReadonlyArray<Fretted> | undefined>(
    (best, candidate) =>
      best === undefined || distanceOf(near, candidate) < distanceOf(near, best) ? candidate : best,
    undefined,
  );
