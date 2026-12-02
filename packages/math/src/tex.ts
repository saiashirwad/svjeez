import { component, group, path, shape, track } from "svjeez";
import type {
  Anim,
  Geometry,
  Paint,
  SceneElement,
  Vec,
  Common,
  Hex,
  Place,
  TextAnchorPlace,
} from "svjeez";

import { SceneError } from "svjeez/render";
import { typeset } from "./mathjax.ts";
import type { Mark, Typeset } from "./mathjax.ts";
import { mapRing, pointsOf } from "./path.ts";
import type { Ring } from "./path.ts";

export interface TexOptions {
  readonly size: number;
  readonly display?: boolean;
  readonly anchor?: TextAnchorPlace;
}

export interface TexProps extends Omit<Common, "anchor">, TexOptions {
  /** The TeX to typeset, as one string: String.raw`\frac{a}{b}`. */
  readonly source: string;
  readonly fill: Anim<Paint>;
  readonly colors?: Readonly<Record<string, Anim<Paint>>>;
  /**
   * How much is drawn, from 0 to 1: a number or a track. Each glyph strokes on, then fills, in order.
   * With several glyphs, each takes a window of 0.6 of the draw, staggered over the rest (a 1s span matches the old `write`; longer ones stretch).
   */
  readonly draw?: Anim<number>;
}

export interface TexBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface TexMeasure extends TexBox {
  readonly baseline: number;
  readonly parts: ReadonlyArray<string>;
  part(id: string): TexBox;
}

const PLACES: Readonly<
  Record<Place | "baseline-left" | "baseline" | "baseline-center" | "baseline-right", Vec>
> = {
  "top-left": [0, 0],
  top: [0.5, 0],
  "top-right": [1, 0],
  left: [0, 0.5],
  center: [0.5, 0.5],
  right: [1, 0.5],
  "bottom-left": [0, 1],
  bottom: [0.5, 1],
  "bottom-right": [1, 1],
  "baseline-left": [0, Number.NaN],
  baseline: [0.5, Number.NaN],
  "baseline-center": [0.5, Number.NaN],
  "baseline-right": [1, Number.NaN],
};

const isFraction = (anchor: TextAnchorPlace): anchor is readonly [number, number] =>
  Array.isArray(anchor);

const fractionOf = (anchor: TextAnchorPlace): Vec => {
  if (isFraction(anchor)) {
    if (anchor.length === 2 && anchor.every(Number.isFinite)) {
      return anchor;
    }
  } else if (anchor === "origin") {
    return [0, 0];
  } else if (Object.hasOwn(PLACES, anchor)) {
    return PLACES[anchor];
  }

  throw new SceneError(
    `tex() takes an anchor that names a place, such as "center" or "baseline-left", or two fractions of its box such as [0.5, 1], got ${JSON.stringify(anchor)}.`,
  );
};

const cache = new Map<string, Typeset>();

const typesetOnce = (source: string, display: boolean): Typeset => {
  const key = `${display ? "D" : "T"}${source}`;
  const found = cache.get(key) ?? typeset(source, display);

  cache.set(key, found);

  return found;
};

const sourceOf = (source: unknown): string => {
  if (typeof source !== "string" || source.trim() === "") {
    throw new SceneError(
      "tex() holds no TeX source.",
      "Give it one string: tex({ size: 32, fill, source: String.raw`\\frac{a}{b}` }).",
    );
  }

  return source;
};

const round = (n: number): number => Math.round(n * 100) / 100 + 0;

const tenth = (n: number): number => Math.round(n * 10) / 10 + 0;

interface Laid {
  readonly marks: ReadonlyArray<Mark & { readonly rings: ReadonlyArray<Ring> }>;
  readonly width: number;
  readonly height: number;
  readonly origin: Vec;
  readonly baseline: number;
}

const lay = (source: string, { size, display = true, anchor = "top-left" }: TexOptions): Laid => {
  if (!(size > 0 && Number.isFinite(size))) {
    throw new SceneError(`tex() needs a size above 0, the pixels in one em, got ${size}.`);
  }
  const { box, marks } = typesetOnce(source, display);
  const k = size / 1000;
  const [width, height, baseline] = [box[2] * k, box[3] * k, -box[1] * k];
  const [u, v] = fractionOf(anchor);
  const origin: Vec = [width * u, Number.isNaN(v) ? baseline : height * v];

  const place = ([x, y]: Vec): Vec => [(x - box[0]) * k - origin[0], (y - box[1]) * k - origin[1]];

  return {
    marks: marks.map((mark) => ({
      ...mark,
      rings: mark.rings.map((ring) => mapRing(ring, place)),
    })),
    width,
    height,
    origin,
    baseline,
  };
};

const geometryOf = (rings: ReadonlyArray<Ring>): Geometry =>
  rings.reduce((built, ring) => {
    let next = built.moveTo(ring.start);

    for (const { to, via } of ring.segments) {
      next = via ? next.curveTo(via[0], via[1], to) : next.lineTo(to);
    }

    return next.close();
  }, path());

const boxOf = (rings: ReadonlyArray<Ring>): TexBox => {
  const points = rings.flatMap(pointsOf);
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];

  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

const partList = (marks: ReadonlyArray<Mark>): Array<string> => [
  ...new Set(marks.flatMap((mark) => mark.parts)),
];

const measure = (source: string, options: TexOptions): TexMeasure => {
  const laid = lay(source, options);
  const parts = partList(laid.marks);

  return {
    x: -laid.origin[0],
    y: -laid.origin[1],
    width: laid.width,
    height: laid.height,
    baseline: laid.baseline - laid.origin[1],
    parts,
    part(id) {
      const marks = laid.marks.filter((mark) => mark.parts.includes(id));

      if (marks.length === 0) {
        throw new SceneError(
          `tex.measure() found no part "${id}" in ${JSON.stringify(source)}.`,
          parts.length > 0
            ? `Its parts are ${parts.map((p) => `"${p}"`).join(", ")}.`
            : `Name one with \\cssId{${id}}{…}.`,
        );
      }

      return boxOf(marks.flatMap((mark) => mark.rings));
    },
  };
};

const NAMES = new Map([
  ["/", "slash"],
  ["path", "symbol"],
]);

const isHex = (color: string): color is Hex => /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color);

interface Tree {
  readonly id?: string;
  readonly items: Array<Mark | Tree>;
}

const isTree = (item: Mark | Tree): item is Tree => "items" in item;

const treeOf = (marks: ReadonlyArray<Mark>, source: string): Tree => {
  const root: Tree = { items: [] };
  const seen = new Set<string>();
  const stack: Array<Tree> = [root];

  for (const mark of marks) {
    let depth = 1;

    while (depth < stack.length && stack[depth]?.id === mark.parts[depth - 1]) {
      depth++;
    }
    stack.length = depth;
    let parent = stack.at(-1) ?? root;

    for (const id of mark.parts.slice(depth - 1)) {
      if (seen.has(id)) {
        throw new SceneError(
          `tex() names two parts "${id}" in ${JSON.stringify(source)}.`,
          String.raw`Give each \cssId{…} its own name.`,
        );
      }
      seen.add(id);
      const tree: Tree = { id, items: [] };

      parent.items.push(tree);
      stack.push(tree);
      parent = tree;
    }

    parent.items.push(mark);
  }

  return root;
};

/**
 * Typesets TeX `source` as one keyed `shape()` per glyph inside a `group()`. `\textcolor{name}{…}` paints from `colors`,
 * `\cssId{name}{…}` makes a keyed part, and `draw` writes each outline on before it fills.
 */
export const tex = Object.assign(
  component<TexProps>({
    name: "tex",
    render: ({ source: given, size, display, anchor, fill, colors = {}, draw, at, ...common }) => {
      const source = sourceOf(given);

      const laid = lay(source, {
        size,
        ...(display !== undefined && { display }),
        ...(anchor !== undefined && { anchor }),
      });

      const total = laid.marks.length;

      const share = total > 1 ? 0.6 : 1;
      const step = total > 1 ? (1 - share) / (total - 1) : 0;

      const paintOf = (mark: Mark): Anim<Paint> => {
        if (mark.color === undefined) {
          return fill;
        }

        const color = Object.hasOwn(colors, mark.color) ? colors[mark.color] : undefined;
        if (color !== undefined) {
          return color;
        }

        if (isHex(mark.color)) {
          return mark.color;
        }

        throw new SceneError(
          `tex() colors part of ${JSON.stringify(source)} with \\color{${mark.color}}, which its colors don't name.`,
          `Give it colors: { ${/^[a-z_$][\w$]*$/i.test(mark.color) ? mark.color : JSON.stringify(mark.color)}: theme.blue }, or write a hex color such as \\color{#2F6FEB}.`,
        );
      };

      let index = 0;
      const outlines: Array<SceneElement> = [];

      const build = (tree: Tree): Array<SceneElement> => {
        const counts = new Map<string, number>();

        return tree.items.map((item) => {
          if (isTree(item)) {
            return group({ key: item.id }, build(item));
          }
          const name = NAMES.get(item.char) ?? (item.char.trim() || "symbol");
          const count = (counts.get(name) ?? 0) + 1;

          counts.set(name, count);
          const key = count === 1 ? name : `${name}#${count}`;
          const { x, y } = boxOf(item.rings);

          const geometry = geometryOf(
            item.rings.map((ring) => mapRing(ring, ([px, py]) => [tenth(px - x), tenth(py - y)])),
          );

          const place: Vec = [round(x), round(y)];
          const paint = paintOf(item);
          const begin = index++ * step;

          if (draw !== undefined) {
            outlines.push(
              shape({
                key: `${outlines.length}`,
                geometry,
                at: place,
                anchor: "top-left",
                stroke: { paint, width: round(size * 0.025), join: "round" },
                draw: track.window(draw, begin, begin + share * 0.7),
                opacity: track.map(
                  track.window(draw, begin + share * 0.7, begin + share),
                  (p) => 1 - p,
                ),
              }),
            );
          }

          return shape({
            key,
            geometry,
            at: place,
            anchor: "top-left",
            fill: paint,
            ...(draw !== undefined && {
              opacity: track.window(draw, begin + share * 0.5, begin + share),
            }),
          });
        });
      };

      const glyphs = build(treeOf(laid.marks, source));

      return group({ ...common, ...(at !== undefined && { at }) }, [
        glyphs,
        draw !== undefined && group({ key: "writing" }, outlines),
      ]);
    },
  }),
  { measure },
);
