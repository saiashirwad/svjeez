import type { BeatRange, Score } from "@svjeez/tab";

/** The beats of measures `a` to `b` (1-based, inclusive), counted across the score from 0 as selections count them. */
export const measureRange = (score: Score, a: number, b: number): BeatRange => {
  const count = (from: number, to: number) =>
    score.measures.slice(from, to).reduce((sum, m) => sum + m.beats.length, 0);
  const from = count(0, a - 1);

  return { from, to: from + count(a - 1, b) - 1 };
};

/** Measure numbers (1-based) whose text differs between two scores' `format()` lines, as "5-8, 12". */
export const changedMeasures = (before: ReadonlyArray<string>, after: ReadonlyArray<string>) => {
  const changed = Array.from({ length: Math.max(before.length, after.length) }, (_, i) => i).filter(
    (i) => before[i] !== after[i],
  );
  const runs: Array<[number, number]> = [];

  for (const i of changed) {
    const last = runs.at(-1);

    if (last !== undefined && last[1] === i - 1) {
      last[1] = i;
    } else {
      runs.push([i, i]);
    }
  }

  return {
    count: changed.length,
    text: runs.map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1}-${b + 1}`)).join(", "),
  };
};
