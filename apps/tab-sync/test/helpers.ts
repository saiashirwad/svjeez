import type { Doc } from "../src/core.ts";

export const STANDARD = ["E", "B", "G", "D", "A", "E"];

export const doc = (
  measures: ReadonlyArray<string>,
  tuning: ReadonlyArray<string> = STANDARD,
): Doc => ({ measures, tuning });

/** A measure line in the shape `format()` writes. */
export const line = (fret: number, string = 3): string =>
  `q ${fret}/${string} ${fret + 2}/${string} |`;
