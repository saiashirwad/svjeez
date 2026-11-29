import { SceneError } from "../model/scene-error";
import type { Box, Vec } from "../model/ir";
import { flat, splitArgs, withCommon } from "./nodes";
import type { Backdrop, Child, Common, SceneElement } from "./nodes";
import { traced } from "./identity";
import { restOf } from "./derived";
import { Anchor, canvasAnchor, fractionOf, placeIn, Ref } from "./refs";
import type { Place } from "./refs";
import type { Arrange, Size } from "./settle";
import { isArray } from "../model/guards";

/** Where something sits in free room: a name, or a fraction from 0 (start) to 1 (end). */
export type Alignment = "start" | "center" | "end" | number;

/** Stack cross-axis alignment, including `"baseline"` for horizontal rows of text. */
export type StackAlignment = Alignment | "baseline";

/** Each child's extra offset along the stack, given the free length and the child count; added to its packed position. */
export type Distribute = (free: number, count: number) => ReadonlyArray<number>;

/** Where children sit along the stack: an Alignment shifts them together, `"spread"` spaces them edge to edge, a function places each. */
export type Justify = Alignment | "spread" | Distribute;

/** Every child moves by the same share of the free room. */
const together =
  (along: number): Distribute =>
  (free, count) =>
    Array.from({ length: count }, () => free * along);

const NAMED = { start: 0, center: 0.5, end: 1 } as const;

const share = (value: Alignment, what: string): number => {
  const found = typeof value === "string" ? NAMED[value] : value;

  if (!(found === Number(found) && Number(found) >= 0 && Number(found) <= 1)) {
    throw new SceneError(
      `${what} takes "start", "center", "end" or a number from 0 to 1, got ${JSON.stringify(value)}.`,
    );
  }

  return Number(found);
};

/** The first child at the start and the last at the end, with equal gaps between. */
const spread: Distribute = (free, count) =>
  Array.from({ length: count }, (_, i) => (count > 1 ? (free * i) / (count - 1) : 0));

const stackJustify = (value: Justify): Distribute => {
  if (typeof value === "function") {
    return value;
  }

  if (value === "spread") {
    return spread;
  }
  const found = typeof value === "string" ? NAMED[value] : value;

  if (!(found === Number(found) && Number(found) >= 0 && Number(found) <= 1)) {
    throw new SceneError(
      `stack() justify takes "start", "center", "end", "spread" or a number from 0 to 1, got ${JSON.stringify(value)}.`,
    );
  }

  return together(Number(found));
};

const room = (value: number | Vec, what: string): Vec => {
  const [x, y] = isArray(value) ? value : [value, value];

  if (!(x >= 0 && y >= 0 && Number.isFinite(x + y))) {
    throw new SceneError(`${what} needs finite lengths of 0 or more, got ${x} and ${y}.`);
  }

  return [x, y];
};

const run = (sizes: ReadonlyArray<number>, from: number, space: number) => {
  let at = from;

  const starts = sizes.map((size) => {
    const start = at;

    at += size + space;

    return start;
  });

  return { starts, end: sizes.length === 0 ? from : at - space };
};

const size = (value: number | undefined, what: string): number | undefined => {
  if (value !== undefined && !(value >= 0 && Number.isFinite(value))) {
    throw new SceneError(`${what} needs a finite length of 0 or more, got ${value}.`);
  }

  return value;
};

const paint = (label: string, { fill, stroke, radius }: Backdrop, padding: number | Vec) => {
  const [px, py] = room(padding, `${label} padding`);
  const line = stroke === undefined ? 0 : restOf(stroke.width ?? 1);

  if (!(line >= 0 && Number.isFinite(line))) {
    throw new SceneError(`${label} needs a stroke width of 0 or more, got ${line}.`);
  }

  return {
    backdrop: {
      ...(fill !== undefined && { fill }),
      ...(stroke !== undefined && { stroke }),
      ...(radius !== undefined && { radius }),
    },
    inset: [px + line, py + line] satisfies Vec,
  };
};

const SUBPIXEL = 1;

/** Parallel layout arrays must contain a measurement for every child or grid track. */
const measureAt = (values: ReadonlyArray<number>, index: number): number => {
  const value = values[index];
  if (value === undefined) {
    throw new Error(`Missing layout measurement at index ${index}.`);
  }
  return value;
};

const fits = (
  label: string,
  where: string,
  side: "wide" | "tall",
  given: number | undefined,
  need: number,
  culprit?: string,
): number => {
  if (given === undefined) {
    return need;
  }

  if (given <= need - SUBPIXEL) {
    throw new SceneError(
      `${where} is ${given} ${side}, but its children${label === "stack()" ? ", gaps" : ""} and padding need ${Math.ceil(need * 100) / 100}.`,
      `Make it ${side === "wide" ? "wider" : "taller"}, or leave out ${side === "wide" ? "width" : "height"} so it fits them.${culprit ? ` (${culprit})` : ""}`,
    );
  }

  return given;
};

export interface StackProps extends Common, Backdrop {
  readonly direction?: "row" | "column";
  readonly gap?: number;
  readonly align?: StackAlignment;
  /** Widen each container child to the stack's inner breadth; `align` then has nothing left to place. */
  readonly stretch?: boolean;
  readonly justify?: Justify;
  readonly padding?: number | Vec;
  readonly width?: number;
  readonly height?: number;
}

export function stack(props?: StackProps, children?: Child): SceneElement;
export function stack(children?: Child): SceneElement;
export function stack(propsOrChildren?: StackProps | Child, children?: Child): SceneElement {
  const args = splitArgs<StackProps, Child>(propsOrChildren, children);
  const {
    direction = "column",
    gap = 0,
    align = "start",
    stretch = false,
    justify = "start",
    padding = 0,
    width,
    height,
    fill,
    stroke,
    radius,
    ...props
  } = args.props;
  const label = "stack()";

  if (direction !== "row" && direction !== "column") {
    throw new SceneError(`stack() takes direction "row" or "column", got "${String(direction)}".`);
  }

  if (!Number.isFinite(gap)) {
    throw new SceneError(`stack() gap needs a finite length, got ${gap}.`);
  }
  const space = gap;
  const { backdrop, inset } = paint(label, { fill, stroke, radius }, padding);
  const row = direction === "row";

  if (align === "baseline" && !row) {
    throw new SceneError('stack() align: "baseline" only applies when direction is "row".');
  }
  const baseline = align === "baseline";
  const cross = baseline ? 0 : share(align, "stack() align");

  const distribute = stackJustify(justify);

  const [wide, tall] = [size(width, "stack() width"), size(height, "stack() height")];

  const sized = (given: Size): Arrange => {
    const [fixedMain, fixedCross] = row ? [given.width, given.height] : [given.height, given.width];

    return (boxes, where, meta) => {
      const mains = boxes.map((box) => (row ? box.width : box.height));
      const sides = boxes.map((box) => (row ? box.height : box.width));
      const [lead, edge] = row ? inset : [inset[1], inset[0]];
      const content = Math.max(0, run(mains, 0, space).end);

      const above = baseline ? sides.map((height, i) => meta?.[i]?.baseline ?? height) : [];

      const maxAbove = baseline ? Math.max(0, ...above) : 0;

      const maxBelow = baseline
        ? Math.max(0, ...sides.map((height, i) => height - measureAt(above, i)))
        : 0;

      const widest = baseline ? maxAbove + maxBelow : Math.max(0, ...sides);
      const [mainSide, crossSide] = row ? (["wide", "tall"] as const) : (["tall", "wide"] as const);

      const largest = (list: ReadonlyArray<number>, unit: "wide" | "tall"): string | undefined => {
        const first = list[0];
        if (!meta || first === undefined) {
          return undefined;
        }
        let best = 0;
        let largestSize = first;

        list.forEach((value, i) => {
          if (value > largestSize) {
            best = i;
            largestSize = value;
          }
        });
        const name = meta[best]?.name;

        return name
          ? `widest child is ${name} at ${Math.ceil(largestSize * 100) / 100} ${unit}`
          : undefined;
      };

      const length = fits(
        label,
        where,
        mainSide,
        fixedMain,
        content + lead * 2,
        largest(mains, mainSide),
      );

      const breadth = fits(
        label,
        where,
        crossSide,
        fixedCross,
        widest + edge * 2,
        largest(sides, crossSide),
      );

      const free = length - lead * 2 - content;
      const across = breadth - edge * 2;
      const shifts = distribute(free, boxes.length);

      if (shifts.length !== boxes.length || !shifts.every(Number.isFinite)) {
        throw new SceneError(
          `stack() justify gave ${shifts.length} offsets for ${boxes.length} children; it needs one finite number for each.`,
        );
      }
      const { starts } = run(mains, lead, space);

      const slots = starts.map((packed, i): Vec => {
        const side = baseline
          ? edge + (across - widest) / 2 + (maxAbove - measureAt(above, i))
          : edge + (across - measureAt(sides, i)) * cross;

        const start = packed + measureAt(shifts, i);

        return row ? [start, side] : [side, start];
      });

      return {
        slots,
        box: { x: 0, y: 0, width: row ? length : breadth, height: row ? breadth : length },
        ...(stretch && { sizes: boxes.map(() => (row ? { height: across } : { width: across })) }),
      };
    };
  };

  const own: Size = {
    ...(wide !== undefined && { width: wide }),
    ...(tall !== undefined && { height: tall }),
  };

  return traced(
    {
      type: "group",
      props: { ...withCommon(props), ...backdrop },
      children: flat(args.children),
      settle: {
        kind: "arrange",
        label,
        arrange: sized(own),
        resize: (size) => sized({ ...size, ...own }),
      },
      layout: { container: "stack", direction, gap: row ? [space, 0] : [0, space] },
      paints: true,
    },
    "stack",
  );
}

export interface GridProps extends Common, Backdrop {
  readonly columns: number;
  readonly gap?: number | Vec;
  readonly justify?: Alignment;
  readonly align?: Alignment;
  readonly padding?: number | Vec;
}

export const grid = (
  {
    columns,
    gap = 0,
    justify = "start",
    align = "start",
    padding = 0,
    fill,
    stroke,
    radius,
    ...props
  }: GridProps,
  children?: Child,
): SceneElement => {
  if (!(Number.isInteger(columns) && columns >= 1)) {
    throw new SceneError(`grid() needs a whole number of columns, 1 or more, got ${columns}.`);
  }
  const [gx, gy] = room(gap, "grid() gap");
  const { backdrop, inset } = paint("grid()", { fill, stroke, radius }, padding);
  const [px, py] = inset;
  const [u, v] = [share(justify, "grid() justify"), share(align, "grid() align")];

  const arrange: Arrange = (boxes) => {
    const widths = Array.from({ length: Math.min(columns, boxes.length) }, () => 0);
    const heights = Array.from({ length: Math.ceil(boxes.length / columns) }, () => 0);

    boxes.forEach((box, i) => {
      const [column, line] = [i % columns, Math.floor(i / columns)];

      widths[column] = Math.max(measureAt(widths, column), box.width);
      heights[line] = Math.max(measureAt(heights, line), box.height);
    });

    const across = run(widths, px, gx);
    const down = run(heights, py, gy);

    return {
      slots: boxes.map((box, i): Vec => {
        const [column, line] = [i % columns, Math.floor(i / columns)];

        return [
          measureAt(across.starts, column) + (measureAt(widths, column) - box.width) * u,
          measureAt(down.starts, line) + (measureAt(heights, line) - box.height) * v,
        ];
      }),
      box: { x: 0, y: 0, width: across.end + px, height: down.end + py },
    };
  };

  return traced(
    {
      type: "group",
      props: { ...withCommon(props), ...backdrop },
      children: flat(children),
      settle: { kind: "arrange", label: "grid()", arrange },
      layout: { container: "grid", gap: [gx, gy] },
      paints: true,
    },
    "grid",
  );
};

export interface CenterProps extends Common, Backdrop {
  readonly padding?: number | Vec;
  readonly width?: number;
  readonly height?: number;
}

/** A box that centers its children, named `label` in errors: a `center()`, or a container built on one. */
export const centered =
  (label: string) =>
  (
    { padding = 0, width, height, fill, stroke, radius, ...props }: CenterProps,
    children?: Child,
  ): Extract<SceneElement, { readonly type: "group" }> => {
    const { backdrop, inset } = paint(label, { fill, stroke, radius }, padding);

    const own: Size = {
      ...(width !== undefined && { width: size(width, `${label} width`) }),
      ...(height !== undefined && { height: size(height, `${label} height`) }),
    };

    const sized =
      (given: Size): Arrange =>
      (boxes, where) => {
        const w = fits(
          label,
          where,
          "wide",
          given.width,
          Math.max(0, ...boxes.map((box) => box.width)) + inset[0] * 2,
        );

        const h = fits(
          label,
          where,
          "tall",
          given.height,
          Math.max(0, ...boxes.map((box) => box.height)) + inset[1] * 2,
        );

        return {
          slots: boxes.map((box): Vec => [(w - box.width) / 2, (h - box.height) / 2]),
          box: { x: 0, y: 0, width: w, height: h },
        };
      };

    return {
      type: "group",
      props: { ...withCommon(props), ...backdrop },
      children: flat(children),
      settle: {
        kind: "arrange",
        label,
        arrange: sized(own),
        resize: (size) => sized({ ...size, ...own }),
      },
      layout: { container: "center" },
      paints: true,
    };
  };

export function center(props?: CenterProps, children?: Child): SceneElement;
export function center(children?: Child): SceneElement;
export function center(propsOrChildren?: CenterProps | Child, children?: Child): SceneElement {
  const args = splitArgs<CenterProps, Child>(propsOrChildren, children);

  return traced(centered("center()")(args.props, args.children), "center");
}

export interface AlignProps extends Omit<Common, "at" | "anchor" | "offset"> {
  readonly to?: "canvas" | Box | Ref;
  readonly place?: Place;
  readonly inset?: number | Vec;
}

export function align(props?: AlignProps, children?: Child): SceneElement;
export function align(children?: Child): SceneElement;
export function align(propsOrChildren?: AlignProps | Child, children?: Child): SceneElement {
  const args = splitArgs<AlignProps, Child>(propsOrChildren, children);
  const { to = "canvas", place = "center", inset = 0, ...props } = args.props;
  const given = (["at", "offset", "anchor"] as const).find((name) => name in props);

  if (given) {
    throw new SceneError(
      `align() places itself against its to, so it takes no ${given}. Move it in with inset, and say which point lands where with place.`,
    );
  }
  const [u, v] = fractionOf(place, "align()");
  const gap = room(inset, "align() inset");
  const label = `align({ place: "${place}" })`;

  const at =
    to === "canvas"
      ? canvasAnchor(`the canvas's ${place}`, (box) => placeIn(box, place, gap, label))
      : // Ref identity distinguishes references from plain boxes; structural lookalikes are not references.
        // oxlint-disable-next-line @nkzw/no-instanceof
        to instanceof Ref
        ? new Anchor(to, `${to.label} (${place})`, (box) => placeIn(box, place, gap, label))
        : placeIn(to, place, gap, label);

  const arrange: Arrange = (boxes) => {
    const slots = boxes.map((box): Vec => [-box.width * u, -box.height * v]);
    const xs = boxes.flatMap((box) => [-box.width * u, -box.width * u + box.width]);
    const ys = boxes.flatMap((box) => [-box.height * v, -box.height * v + box.height]);

    if (boxes.length === 0) {
      return { slots, box: { x: 0, y: 0, width: 0, height: 0 } };
    }
    const [x, y] = [Math.min(...xs), Math.min(...ys)];

    return { slots, box: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y } };
  };

  return traced(
    {
      type: "group",
      props: { ...withCommon(props), offset: at },
      children: flat(args.children),
      settle: { kind: "arrange", label: "align()", arrange },
      layout: { container: "align" },
    },
    "align",
  );
}
