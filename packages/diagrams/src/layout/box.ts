import { SceneError } from "svjeez/render";
import type { Direction } from "../types.ts";

export type { Direction };

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly w: number;
  readonly h: number;
}

export interface Box extends Point, Size {}

export function flip(value: Box): Box;
export function flip(value: Point): Point;
export function flip(value: Box | Point): Box | Point {
  return "w" in value
    ? { x: value.y, y: value.x, w: value.h, h: value.w }
    : { x: value.y, y: value.x };
}

export function mirror(value: Box, axis: "x" | "y"): Box;
export function mirror(value: Point, axis: "x" | "y"): Point;
export function mirror(value: Box | Point, axis: "x" | "y"): Box | Point {
  const [w, h] = "w" in value ? [value.w, value.h] : [0, 0];

  return axis === "x" ? { ...value, x: -value.x - w } : { ...value, y: -value.y - h };
}

export const DIRECTIONS: ReadonlyArray<Direction> = ["TB", "LR", "BT", "RL"];

export const isVertical = (direction: Direction): boolean =>
  direction === "TB" || direction === "BT";

export const maxOf = (values: ReadonlyArray<number>): number => {
  let max = -Infinity;

  for (const v of values) {
    if (v > max) {
      max = v;
    }
  }

  return max;
};

export const minOf = (values: ReadonlyArray<number>): number => {
  let min = Infinity;

  for (const v of values) {
    if (v < min) {
      min = v;
    }
  }

  return min;
};

export const union = (boxes: ReadonlyArray<Box>): Box => {
  const [left, top] = [minOf(boxes.map((b) => b.x)), minOf(boxes.map((b) => b.y))];

  return {
    x: left,
    y: top,
    w: maxOf(boxes.map((b) => b.x + b.w)) - left,
    h: maxOf(boxes.map((b) => b.y + b.h)) - top,
  };
};

export const around = (points: ReadonlyArray<Point>): Box =>
  union(points.map((p) => ({ ...p, w: 0, h: 0 })));

export const simplify = (points: ReadonlyArray<Point>): Array<Point> =>
  points.reduce<Array<Point>>((out, p) => {
    const [a, b] = [out.at(-2), out.at(-1)];

    if (b && b.x === p.x && b.y === p.y) {
      return out;
    }

    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) {
      out[out.length - 1] = p;
    } else {
      out.push(p);
    }

    return out;
  }, []);

export const indexing = (ids: ReadonlyArray<string>, missing: (id: string) => string) => {
  const index = new Map(ids.map((id, i) => [id, i]));

  return {
    unique: index.size === ids.length,
    at: (id: string): number => {
      const i = index.get(id);

      if (i === undefined) {
        throw new SceneError(missing(id));
      }

      return i;
    },
  };
};
