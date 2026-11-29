import { alongOutline, contoursOf, lengthOf, outlineBoxOf } from "../model/geometry";
import { lineCubic } from "../model/curve";
import type { Box, Contour, Cubic, Geometry as Outline, Vec } from "../model/ir";
import { SceneError } from "../model/scene-error";
import { finitePoint, outlineOf } from "./values";
import type { Geometry } from "./values";
import { isNumber, isArray } from "../model/guards";
import { add } from "../model/vec";

export interface AroundOptions {
  readonly about?: Vec;
  readonly offset?: number;
}

export interface PointAt {
  readonly point: Vec;
  readonly angle: number;
}

export interface SplineOptions {
  readonly closed?: boolean;
  readonly tension?: number;
}

const DEG = Math.PI / 180;

const isBuilder = (
  shape: Geometry | ((deg: number, index: number) => Geometry),
): shape is (deg: number, index: number) => Geometry => typeof shape === "function";

const finiteNumber = (value: number, what: string, label: string): void => {
  if (!Number.isFinite(value)) {
    throw new SceneError(`${what} needs a finite ${label}, got ${value}.`);
  }
};

const transformOutline = (geometry: Geometry, map: (point: Vec) => Vec): Outline => {
  const outline = outlineOf(geometry);

  switch (outline.kind) {
    case "line":
      return { kind: "line", from: map(outline.from), to: map(outline.to) };
    case "points":
      return { kind: "points", points: outline.points.map(map), closed: outline.closed };
    default:
      return {
        kind: "path",
        contours: contoursOf(outline).map((contour) => ({
          start: map(contour.start),
          curves: contour.curves.map(([c1, c2, to]): Cubic => [map(c1), map(c2), map(to)]),
          closed: contour.closed,
        })),
        rule: outline.kind === "path" ? outline.rule : "nonzero",
      };
  }
};

export const moved = (geometry: Geometry, by: Vec): Outline => {
  if (!by.every((n) => Number.isFinite(n))) {
    throw new SceneError(`moved() needs a finite point to move by, got ${JSON.stringify(by)}.`);
  }

  return transformOutline(geometry, (point) => add(point, by));
};

/**
 * The point `radius` from `about` (default `[0, 0]`) at `deg` degrees, measured clockwise from +x as `rotated()` and
 * `rotate` turn: `polar(10, 90)` is `[0, 10]`, straight down.
 */
export const polar = (radius: number, deg: number, about: Vec = [0, 0]): Vec => {
  finiteNumber(radius, "polar()", "radius");
  finiteNumber(deg, "polar()", "angle");
  finitePoint(about, "polar()");

  const rad = deg * DEG;

  return [about[0] + radius * Math.cos(rad), about[1] + radius * Math.sin(rad)];
};

/** Rotates `geometry` clockwise by `deg` degrees around `about` (default `[0, 0]`). */
export const rotated = (geometry: Geometry, deg: number, about: Vec = [0, 0]): Outline => {
  finiteNumber(deg, "rotated()", "angle");
  finitePoint(about, "rotated()");

  const rad = deg * DEG;
  const [cos, sin] = [Math.cos(rad), Math.sin(rad)];
  const [cx, cy] = about;

  return transformOutline(geometry, ([x, y]) => {
    const [dx, dy] = [x - cx, y - cy];

    return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
  });
};

/** Scales `geometry` by `factor` (uniform or `[sx, sy]`) around `about` (default `[0, 0]`). */
export const scaled = (geometry: Geometry, factor: number | Vec, about: Vec = [0, 0]): Outline => {
  const [sx, sy] = isArray(factor) ? factor : [factor, factor];

  finiteNumber(sx, "scaled()", "scale");
  finiteNumber(sy, "scaled()", "scale");
  finitePoint(about, "scaled()");

  const [cx, cy] = about;

  return transformOutline(geometry, ([x, y]) => [cx + (x - cx) * sx, cy + (y - cy) * sy]);
};

/**
 * Reflects `geometry` across an axis through `about` (default `[0, 0]`):
 * `"x"` mirrors horizontally across `x = about[0]`, `"y"` mirrors vertically across `y = about[1]`,
 * or a finite angle in degrees reflects across the line at that angle clockwise from +X.
 */
export const mirrored = (
  geometry: Geometry,
  axis: "x" | "y" | number = "x",
  about: Vec = [0, 0],
): Outline => {
  finitePoint(about, "mirrored()");

  const [cx, cy] = about;

  if (axis === "x") {
    return transformOutline(geometry, ([x, y]) => [2 * cx - x, y]);
  }

  if (axis === "y") {
    return transformOutline(geometry, ([x, y]) => [x, 2 * cy - y]);
  }

  if (!isNumber(axis) || !Number.isFinite(axis)) {
    throw new SceneError(
      `mirrored() takes axis "x", "y" or a finite angle in degrees, got ${String(axis)}.`,
    );
  }

  const rad = 2 * axis * DEG;
  const [cos, sin] = [Math.cos(rad), Math.sin(rad)];

  return transformOutline(geometry, ([x, y]) => {
    const [dx, dy] = [x - cx, y - cy];

    return [cx + dx * cos + dy * sin, cy + dx * sin - dy * cos];
  });
};

/** Combines contours from any number of geometries into one compound path (e.g. for one `draw` track). */
export const merge = (...geometries: ReadonlyArray<Geometry>): Outline => ({
  kind: "path",
  contours: geometries.flatMap((geometry) => contoursOf(outlineOf(geometry))),
  rule: "nonzero",
});

/** Repeats a geometry (or builder function) evenly `count` times around `about`, merged into one path. */
export const around = (
  count: number,
  shape: Geometry | ((deg: number, index: number) => Geometry),
  { about = [0, 0], offset = 0 }: AroundOptions = {},
): Outline => {
  if (!Number.isInteger(count) || count < 0) {
    throw new SceneError(`around() needs a whole count of 0 or more, got ${count}.`);
  }

  finitePoint(about, "around()");
  finiteNumber(offset, "around()", "offset");

  if (count === 0) {
    return { kind: "path", contours: [], rule: "nonzero" };
  }

  const step = 360 / count;

  const copies = Array.from({ length: count }, (_, i) => {
    const deg = offset + step * i;

    return isBuilder(shape) ? shape(deg, i) : rotated(shape, deg, about);
  });

  return merge(...copies);
};

const reverseContour = (contour: Contour): Contour => {
  const { start, curves, closed } = contour;

  const last = curves.at(-1);
  if (!last) {
    return contour;
  }

  const end = last[2];
  let prev = start;
  const reversedCurves = curves
    .map(([c1, c2, to]): Cubic => {
      const reversed: Cubic = [c2, c1, prev];
      prev = to;
      return reversed;
    })
    .reverse();

  return { start: end, curves: reversedCurves, closed };
};

/** Reverses contour direction so `draw` / `trim` traces from the opposite end. */
export const reversed = (geometry: Geometry): Outline => {
  const outline = outlineOf(geometry);

  switch (outline.kind) {
    case "line":
      return { kind: "line", from: outline.to, to: outline.from };
    case "points": {
      const [first, ...rest] = outline.points;
      return {
        kind: "points",
        points:
          outline.closed && first ? [first, ...rest.reverse()] : [...outline.points].reverse(),
        closed: outline.closed,
      };
    }
    default:
      return {
        kind: "path",
        contours: contoursOf(outline).map(reverseContour).reverse(),
        rule: outline.kind === "path" ? outline.rule : "nonzero",
      };
  }
};

/** Tight axis-aligned bounding box `{ x, y, width, height }` of any geometry. */
export const bounds = (geometry: Geometry): Box => outlineBoxOf(outlineOf(geometry));

/** Total arc length of any geometry in scene units. */
export const length = (geometry: Geometry): number => lengthOf(outlineOf(geometry));

/** Point and tangent angle (in degrees) at normalized arc-length `t` (0 to 1) along `geometry`. */
export const pointAt = (geometry: Geometry, t: number): PointAt => {
  if (!(t >= 0 && t <= 1 && Number.isFinite(t))) {
    throw new SceneError(`pointAt() needs t from 0 to 1, got ${t}.`);
  }

  const outline = outlineOf(geometry);
  const total = lengthOf(outline);
  const heading = alongOutline(outline, t * total);

  return { point: heading.point, angle: heading.angle / DEG };
};

const isClosedOutline = (outline: Outline): boolean => {
  switch (outline.kind) {
    case "rect":
    case "ellipse":
      return true;
    case "arc":
    case "line":
      return false;
    case "points":
      return outline.closed;
    case "path":
      return outline.contours.length > 0 && outline.contours.every((c) => c.closed);
  }
};

/** `count` points spread evenly by arc length along `geometry`. */
export const along = (geometry: Geometry, count: number): Array<Vec> => {
  if (!Number.isInteger(count) || count < 0) {
    throw new SceneError(`along() needs a whole count of 0 or more, got ${count}.`);
  }

  if (count === 0) {
    return [];
  }

  const outline = outlineOf(geometry);
  const closed = isClosedOutline(outline);
  const total = lengthOf(outline);

  if (count === 1) {
    return [alongOutline(outline, closed ? 0 : total * 0.5).point];
  }

  const denom = closed ? count : count - 1;

  return Array.from({ length: count }, (_, i) => alongOutline(outline, (i / denom) * total).point);
};

/** Smooth Catmull–Rom cubic spline passing through `points`. */
export const spline = (
  points: ReadonlyArray<Vec>,
  { closed = false, tension = 0.5 }: SplineOptions = {},
): Outline => {
  const [first, second] = points;
  if (!first || !second) {
    throw new SceneError(`spline() needs two points or more, got ${points.length}.`);
  }

  finiteNumber(tension, "spline()", "tension");

  for (const point of points) {
    finitePoint(point, "spline()");
  }

  const n = points.length;

  if (n === 2) {
    const [a, b] = [first, second];

    return {
      kind: "path",
      contours: [
        {
          start: a,
          curves: closed ? [lineCubic(a, b), lineCubic(b, a)] : [lineCubic(a, b)],
          closed,
        },
      ],
      rule: "nonzero",
    };
  }

  const at = (i: number): Vec => {
    const point = points[closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i))];
    if (!point) {
      throw new SceneError("spline() needs a point at every index.");
    }
    return point;
  };

  const scale = tension / 3;
  const count = closed ? n : n - 1;

  const curves = Array.from({ length: count }, (_, i): Cubic => {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];

    return [
      [p1[0] + (p2[0] - p0[0]) * scale, p1[1] + (p2[1] - p0[1]) * scale],
      [p2[0] - (p3[0] - p1[0]) * scale, p2[1] - (p3[1] - p1[1]) * scale],
      p2,
    ];
  });

  return { kind: "path", contours: [{ start: first, curves, closed }], rule: "nonzero" };
};
