import { n1 } from "./hash.ts";

/** One cubic piece of an outline: control, control, end. */
export type Cubic = readonly [
  readonly [number, number],
  readonly [number, number],
  readonly [number, number],
];

/**
 * Path data for a motif drawn once in its own units: from `start`, the cubics in order, at `at`, scaled by `size`;
 * `flip` mirrors it across x (-1) or y (-1). With `closed: "mirror"` the outline then returns along its own mirror
 * image across x, so a right-hand half-profile that ends on the axis becomes a symmetric closed shape.
 */
export const outline = (
  start: readonly [number, number],
  cubics: ReadonlyArray<Cubic>,
  at: readonly [number, number],
  size = 1,
  flip: readonly [number, number] = [1, 1],
  closed: "open" | "close" | "mirror" = "close",
): string => {
  const point = ([x, y]: readonly [number, number], mirror = 1) =>
    `${n1(at[0] + x * mirror * flip[0] * size)} ${n1(at[1] + y * flip[1] * size)}`;
  let d = `M${point(start)}`;

  for (const [a, b, c] of cubics) {
    d += `C${point(a)} ${point(b)} ${point(c)}`;
  }

  if (closed === "mirror") {
    // Back along the left-hand mirror image: each cubic reversed, its controls swapped.
    const ends = [start, ...cubics.map(([, , end]) => end)];

    for (const [i, [a, b]] of [...cubics.entries()].toReversed()) {
      d += `C${point(b, -1)} ${point(a, -1)} ${point(ends[i] ?? start, -1)}`;
    }
  }

  return closed === "open" ? d : d + "z";
};
