import type { Color } from "svjeez";
import { mix } from "./kit.tsx";
import type { Look } from "./kit.tsx";

/** The i-th categorical color of a diagram's palette; past the last it repeats, softened. */
export const series = (l: Look, i: number): Color => {
  const base = l.series[i % l.series.length];
  if (base === undefined || base === null) {
    throw new Error("Expected base to be present.");
  }
  const round = Math.floor(i / l.series.length);

  return round === 0
    ? base
    : mix(base, l.colors.background, 1 - Math.max(0.35, 0.75 - round * 0.2));
};
