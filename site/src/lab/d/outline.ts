export type Point = readonly [x: number, y: number];

/** A closed drawing centered on its mean, y up, its longer side 2 long: the units the scene measures its circles in. */
export type Outline = ReadonlyArray<Point>;

export const outlineOf = (points: ReadonlyArray<Point>): Outline => {
  const n = points.length;
  const mx = points.reduce((s, [x]) => s + x, 0) / n;
  const my = points.reduce((s, [, y]) => s + y, 0) / n;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);

  const half =
    Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 || 1;

  return points.map(([x, y]) => [(x - mx) / half, -(y - my) / half]);
};

/** Path data through points at a fixed precision, closed when the drawing is. */
export const polylineD = (
  points: ReadonlyArray<Point>,
  closed: boolean,
  precision: number,
): string => {
  const n = (v: number) => Number(v.toFixed(precision));
  const parts = points.map(([x, y]) => `${n(x)} ${n(y)}`);

  return parts.length === 0 ? "" : `M${parts.join("L")}${closed && parts.length > 1 ? "Z" : ""}`;
};
