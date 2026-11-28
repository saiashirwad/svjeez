import { blur, group, polygon, shadow, shape } from "svjeez";
import type { Anim, SceneElement, Hex, StrokeProps } from "svjeez";

import type { Background, BorderStyle, Color, Rect, Shadow, Side } from "../schema.ts";
import { layer } from "./background.ts";
import { colorKey, painted } from "./context.ts";
import type { Context } from "./context.ts";
import { expand, innerRadii, inset, outline, ring, rounded } from "./geometry.ts";
import type { Radii, Sides, Vec } from "./geometry.ts";

/** Where a layer is drawn: the border box in the element's frame, the corners, and who to blame. */
export interface Where {
  readonly box: Rect;
  readonly radii: Radii | undefined;
  readonly path: string;
  readonly ctx: Context;
}

/** Whether every side of the border that draws is solid and opaque, so nothing shows through it from behind. */
export const hides = (sides: readonly [Side, Side, Side, Side] | undefined): boolean =>
  !!sides &&
  sides.every((side) => {
    if (side.width <= 0 || side.style === "none" || side.style === "hidden") {
      return true;
    }

    const paint = painted(side.color);

    return (
      !paint ||
      (side.style === "solid" && (paint.pair?.every((one) => one.alpha >= 1) ?? paint.alpha >= 1))
    );
  });

/**
 * The background color and each image and gradient layer, bottom first.
 * `visible` is the part of the box an opaque border leaves showing, which layers need not draw beyond.
 */
export const backgrounds = (
  color: Color | undefined,
  layers: ReadonlyArray<Background> | undefined,
  where: Where,
  /** The background color as a track, when an animation drives it: drawn even where the page is clear at the captured moment. */
  moving?: Anim<Hex>,
  visible?: Rect,
): Array<SceneElement> => {
  const out: Array<SceneElement> = [];
  const geometry = rounded(where.box, where.radii);
  const fill = painted(color);

  if (moving) {
    out.push(shape({ key: "background", ...geometry, fill: moving }));
  } else if (fill) {
    out.push(shape({ key: "background", ...geometry, fill: fill.rgba }));
  }

  [...(layers ?? [])].reverse().forEach((one, i, all) => {
    const n = all.length - i;
    const drawn = layer(one, `${one.kind === "image" ? "image" : "gradient"}${n}`, where, visible);

    if (drawn) {
      out.push(drawn);
    }
  });

  return out;
};

const PLAIN: ReadonlySet<BorderStyle> = new Set(["solid", "dashed", "dotted", "double"]);

const dashes = (style: BorderStyle, w: number): Pick<StrokeProps, "dash" | "cap"> =>
  style === "dashed"
    ? { dash: [w * 3, w * 3] }
    : style === "dotted"
      ? { dash: [0.001, w * 2], cap: "round" }
      : {};

/**
 * One uniform line: a stroke of `width` whose middle runs `centre` px inside the box's edge (outside, when negative).
 * Core strokes straddle their outline, so an edge-aligned border is the outline pulled in by half a width.
 */
const line = (
  key: string,
  { box, radii }: Where,
  centre: number,
  width: number,
  style: BorderStyle,
  color: Color,
): Array<SceneElement> => {
  const paint = painted(color);
  const middle = expand(box, radii, -centre);

  if (!paint || width <= 0 || middle.box.width < 0 || middle.box.height < 0) {
    return [];
  }

  return [
    shape({
      key,
      ...rounded(middle.box, middle.radii, width),
      stroke: { paint: paint.rgba, width, ...dashes(style, width) },
    }),
  ];
};

/** A uniform border or outline of `width`, whose outer edge is `outer` px inside the box. */
const uniform = (
  key: string,
  where: Where,
  outer: number,
  width: number,
  style: BorderStyle,
  color: Color,
): Array<SceneElement> => {
  if (!PLAIN.has(style)) {
    where.ctx.note(where.path, `${key}-style ${style} is drawn solid`);
  }

  if (style === "double" && width >= 3) {
    const third = width / 3;

    return [
      ...line(key, where, outer + third / 2, third, "solid", color),
      ...line(`${key}2`, where, outer + width - third / 2, third, "solid", color),
    ];
  }

  return line(
    key,
    where,
    outer + width / 2,
    width,
    PLAIN.has(style) && style !== "double" ? style : "solid",
    color,
  );
};

/** The widths of the sides that draw. */
const width = (side: Side) => (side.style === "none" || side.style === "hidden" ? 0 : side.width);

export const widthsOf = (sides: readonly [Side, Side, Side, Side] | undefined): Sides => {
  return sides
    ? [width(sides[0]), width(sides[1]), width(sides[2]), width(sides[3])]
    : [0, 0, 0, 0];
};

export const border = (
  sides: readonly [Side, Side, Side, Side],
  where: Where,
): Array<SceneElement> => {
  const { box, radii, path, ctx } = where;

  const widths = widthsOf(sides);
  const [top] = sides;

  if (
    sides.every(
      (side, i) =>
        required(widths[i], "border width") > 0 &&
        side.width === top.width &&
        side.style === top.style &&
        side.color === top.color,
    )
  ) {
    return uniform("border", where, 0, top.width, top.style, top.color);
  }

  if (sides.some((side, i) => required(widths[i], "border width") > 0 && side.style !== "solid")) {
    ctx.note(path, "a border with different sides is drawn solid");
  }

  const drawn = sides.flatMap((side, i) => {
    const paint = painted(side.color);

    return paint && required(widths[i], "border width") > 0 ? [{ side: i, paint }] : [];
  });

  const inner = inset(box, widths);

  const edge = ring(
    outline(box, radii),
    inner.width > 0 && inner.height > 0 ? outline(inner, innerRadii(radii, widths)) : undefined,
  );

  if (new Set(drawn.map(({ paint }) => colorKey(paint.rgba))).size <= 1) {
    return drawn[0] ? [shape({ key: "border", geometry: edge, fill: drawn[0].paint.rgba })] : [];
  }

  const { x, y, width: w, height: h } = box;
  const [t, r, b, l] = widths;

  const wedges: ReadonlyArray<ReadonlyArray<Vec>> = [
    [
      [x, y],
      [x + w, y],
      [x + w - r, y + t],
      [x + l, y + t],
    ],
    [
      [x + w, y],
      [x + w, y + h],
      [x + w - r, y + h - b],
      [x + w - r, y + t],
    ],
    [
      [x + w, y + h],
      [x, y + h],
      [x + l, y + h - b],
      [x + w - r, y + h - b],
    ],
    [
      [x, y + h],
      [x, y],
      [x + l, y + t],
      [x + l, y + h - b],
    ],
  ];

  const names = ["top", "right", "bottom", "left"];

  return [
    group(
      { key: "border", clip: edge },
      drawn.map(({ side, paint }) =>
        shape({
          key: names[side],
          geometry: polygon(...required(wedges[side], "border wedge")),
          fill: paint.rgba,
        }),
      ),
    ),
  ];
};

export const outlineOf = (
  {
    width,
    offset,
    color,
    style,
  }: { width: number; offset: number; color: Color; style: BorderStyle },
  where: Where,
): Array<SceneElement> =>
  style === "none" || style === "hidden"
    ? []
    : uniform("outline", where, -(offset + width), width, style, color);

/** CSS blur radius to a Gaussian standard deviation. */
const deviation = (radius: number): number => radius / 2;

/** What each shadow needs from the box: its padding box, for an inset one. */
export const shadows = (
  list: ReadonlyArray<Shadow>,
  where: Where,
  padding: { readonly box: Rect; readonly radii: Radii | undefined },
) => {
  const below: Array<SceneElement> = [];
  const above: Array<SceneElement> = [];
  const { box, radii } = where;

  [...list].reverse().forEach((one, i, all) => {
    const paint = painted(one.color);
    const n = all.length - i;

    if (!paint) {
      return;
    }

    const sigma = deviation(one.blur);
    const reach = Math.abs(one.x) + Math.abs(one.y) + one.blur * 3 + Math.abs(one.spread) + 1;

    if (one.inset) {
      const hole = expand(
        { ...padding.box, x: padding.box.x + one.x, y: padding.box.y + one.y },
        padding.radii,
        -one.spread,
      );

      const lit = expand(padding.box, padding.radii, reach);

      above.push(
        group(
          { key: `inset-shadow${n}`, clip: outline(padding.box, padding.radii) },
          shape({
            key: "shadow",
            geometry: ring(
              outline(lit.box, lit.radii),
              hole.box.width > 0 && hole.box.height > 0 ? outline(hole.box, hole.radii) : undefined,
            ),
            fill: paint.hex,
            opacity: paint.alpha,
            ...(sigma > 0 && { effects: [blur(sigma)] }),
          }),
        ),
      );

      return;
    }

    const outside = expand(box, radii, reach);
    const cut = ring(outline(outside.box, outside.radii), outline(box, radii));

    if (one.spread === 0) {
      below.push(
        group(
          { key: `shadow${n}`, clip: cut },
          shape({
            key: "caster",
            ...rounded(box, radii),
            fill: "#000000",
            effects: [
              shadow({
                color: paint.hex,
                offset: [one.x, one.y],
                blur: sigma,
                opacity: paint.alpha,
              }),
            ],
          }),
        ),
      );

      return;
    }

    const spread = expand(box, radii, one.spread);

    if (spread.box.width <= 0 || spread.box.height <= 0) {
      return;
    }

    below.push(
      group(
        { key: `shadow${n}`, clip: cut },
        shape({
          key: "caster",
          ...rounded(
            { ...spread.box, x: spread.box.x + one.x, y: spread.box.y + one.y },
            spread.radii,
          ),
          fill: paint.hex,
          opacity: paint.alpha,
          ...(sigma > 0 && { effects: [blur(sigma)] }),
        }),
      ),
    );
  });

  return { below, above };
};
import { required } from "../required.ts";
