import type { Feature, FeatureCollection, Geometry, Polygon, Position } from "geojson";
import { simplifyPoints } from "./simplify.ts";

const ringHelper = (positions: ReadonlyArray<Position>): Strand => ({
  points: positions.slice(0, -1).map(vec),
  closed: true,
});

const lineHelper = (positions: ReadonlyArray<Position>): Unit => ({
  strands: [{ points: positions.map(vec), closed: false }],
});

export type Outline = Geometry | Feature | FeatureCollection;

export type Vec3 = readonly [number, number, number];

export const RAD = Math.PI / 180;

export const ORIGIN: Vec3 = [0, 0, 0];

export const vec = ([lon, lat]: readonly [number, number] | ReadonlyArray<number>): Vec3 => {
  const [l, p] = [lon * RAD, lat * RAD];

  return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
};

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a));

export const angle = (a: Vec3, b: Vec3) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));

export const slerp = (a: Vec3, b: Vec3, u: number): Vec3 => {
  const theta = angle(a, b);

  if (theta < 1e-9) {
    return a;
  }
  const [wa, wb] = [Math.sin((1 - u) * theta), Math.sin(u * theta)];

  return scale(add(scale(a, wa), scale(b, wb)), 1 / Math.sin(theta));
};

export interface Strand {
  readonly points: ReadonlyArray<Vec3>;
  readonly closed: boolean;
}

export interface Unit {
  readonly strands: ReadonlyArray<Strand>;
  readonly polygon?: Polygon;
}

const polygon = (coordinates: Array<Array<Position>>): Unit => ({
  strands: coordinates.map(ringHelper),
  polygon: { type: "Polygon", coordinates },
});

export const units = (object: Outline): Array<Unit> => {
  const geometry = (g: Geometry | null): Array<Unit> => {
    if (!g) {
      return [];
    }

    switch (g.type) {
      case "Point":
      case "MultiPoint":
        return [];
      case "LineString":
        return [lineHelper(g.coordinates)];
      case "MultiLineString":
        return g.coordinates.map(lineHelper);
      case "Polygon":
        return [polygon(g.coordinates)];
      case "MultiPolygon":
        return g.coordinates.map(polygon);
      case "GeometryCollection":
        return g.geometries.flatMap(geometry);
    }
  };

  switch (object.type) {
    case "Feature":
      return geometry(object.geometry);
    case "FeatureCollection":
      return object.features.flatMap((f) => geometry(f.geometry));
    default:
      return geometry(object);
  }
};

const simplifyStrand = (points: ReadonlyArray<Vec3>, degrees: number): Array<Vec3> => {
  if (points.length < 3 || degrees <= 0) {
    return [...points];
  }
  const epsilon = Math.sin(degrees * RAD);

  return simplifyPoints(points, epsilon, (a, b) => {
    const normal = cross(a, b);
    const length = Math.hypot(...normal);

    return (p) => (length > 1e-12 ? Math.abs(dot(p, normal)) / length : Math.sin(angle(p, a)));
  });
};

/** A strand with the points it needs only coarsely (`keep` false) simplified to `degrees`, and the others untouched. */
export const coarsen = (strand: Strand, keep: ReadonlyArray<boolean>, degrees: number): Strand => {
  const first = keep.indexOf(true);

  if (first < 0) {
    return { ...strand, points: simplifyStrand(strand.points, degrees) };
  }
  const start = strand.closed ? first : 0;
  const points = [...strand.points.slice(start), ...strand.points.slice(0, start)];
  const flags = [...keep.slice(start), ...keep.slice(0, start)];
  const out: Array<Vec3> = [];
  let i = 0;

  while (i < points.length) {
    if (flags[i]) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- ready() rejects short strands; coarsening and densification use bounded neighbor indices.
      out.push(points[i]!);
      i++;
      continue;
    }

    let j = i;

    while (j < points.length && !flags[j]) {
      j++;
    }

    const ends = [
      out.at(-1),
      ...points.slice(i, j),
      j < points.length || strand.closed ? points[j % points.length] : undefined,
    ];

    const run = ends.filter((p): p is Vec3 => p !== undefined);
    out.push(
      ...simplifyStrand(run, degrees).slice(
        out.length > 0 ? 1 : 0,
        j < points.length || strand.closed ? -1 : undefined,
      ),
    );
    i = j;
  }

  return { ...strand, points: out };
};

const densify = (points: ReadonlyArray<Vec3>, closed: boolean, degrees: number): Array<Vec3> => {
  const out: Array<Vec3> = [];
  const legs = closed ? points.length : points.length - 1;

  for (let i = 0; i < legs; i++) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- ready() rejects short strands; coarsening and densification use bounded neighbor indices.
    const [a, b] = [points[i]!, points[(i + 1) % points.length]!];
    const pieces = Math.max(1, Math.ceil(angle(a, b) / (degrees * RAD)));

    for (let k = 0; k < pieces; k++) {
      out.push(slerp(a, b, k / pieces));
    }
  }

  if (!closed) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- ready() rejects short strands; coarsening and densification use bounded neighbor indices.
    out.push(points.at(-1)!);
  }

  return out;
};

const dedupe = (points: ReadonlyArray<Vec3>): Array<Vec3> =>
  // oxlint-disable-next-line typescript/no-non-null-assertion -- ready() rejects short strands; coarsening and densification use bounded neighbor indices.
  points.filter((p, i) => i === 0 || angle(p, points[i - 1]!) > 1e-7);

const ready = (strand: Strand, simplify: number, step: number): Array<Strand> => {
  const kept = dedupe(strand.points.filter((p) => Math.abs(p[2]) < 1 - 1e-9));
  // oxlint-disable-next-line typescript/no-non-null-assertion -- ready() rejects short strands; coarsening and densification use bounded neighbor indices.
  const loop = strand.closed && kept.length > 1 && angle(kept[0]!, kept.at(-1)!) < 1e-7;
  const points = simplifyStrand(loop ? kept.slice(0, -1) : kept, simplify);

  if (points.length < (strand.closed ? 3 : 2)) {
    return [];
  }

  return [{ points: densify(points, strand.closed, step), closed: strand.closed }];
};

export const prepare = (object: Outline, simplify: number, step: number): Array<Unit> =>
  units(object).flatMap((unit): Array<Unit> => {
    const [outer, ...holes] = unit.strands;
    const first = outer ? ready(outer, simplify, step) : [];

    if (first.length === 0) {
      return [];
    }

    return [
      {
        ...unit,
        strands: [...first, ...holes.flatMap((hole) => ready(hole, simplify, step))],
      },
    ];
  });
