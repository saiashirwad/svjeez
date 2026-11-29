import { component, group, path, shape, track } from "svjeez";
import type { Anim, Common, Geometry, Paint, SceneElement, StrokeProps, Vec } from "svjeez";

import { SceneError } from "svjeez/render";
import type { Model } from "svjeez/render";

export interface IconData {
  readonly grid: number;
  readonly kind: "outline" | "solid";
  readonly paths: ReadonlyArray<string>;
}

type PerPiece = (piece: number, pieces: number) => Anim<number>;

export type IconDraw = Anim<number> | PerPiece;

interface Base extends Common {
  readonly icon: IconData;
  readonly size?: number;
  /** Over the default outline, whose width is in the icon's own grid units. */
  readonly stroke?: Partial<StrokeProps>;
}

export interface IconProps extends Base {
  readonly color: Anim<Paint>;
  readonly draw?: IconDraw;
}

const WIDTH = 2;

const positive = (value: number): boolean => Number.isFinite(value) && value > 0;

const isPerPiece = (draw: IconDraw | undefined): draw is PerPiece => typeof draw === "function";

const check = (icon: IconData, size: number, props: IconProps): void => {
  if (!icon || !Array.isArray(icon.paths)) {
    throw new SceneError(
      "icon() has no icon to draw.",
      'Import one, as in import { rocket } from "@svjeez/icons/tabler", or pass { grid, kind, paths } of your own.',
    );
  }

  if (!positive(icon.grid)) {
    throw new SceneError(
      `icon() has an icon whose grid is ${String(icon.grid)}.`,
      "The grid is the positive side of the icon's square, such as 24.",
    );
  }

  if (icon.kind !== "outline" && icon.kind !== "solid") {
    throw new SceneError(
      `icon() has an icon whose kind is ${JSON.stringify(icon.kind)}.`,
      'The kind is "outline" or "solid".',
    );
  }

  if (
    !icon.paths.length ||
    icon.paths.some((d: unknown) => typeof d !== "string" || !/^\s*[Mm]/.test(d))
  ) {
    throw new SceneError(
      "icon() has an icon whose paths are empty or are not path data.",
      'Give paths a list of path data strings, each starting with M, as in ["M4 12h16"].',
    );
  }

  if (!positive(size)) {
    throw new SceneError(
      `icon() has a size of ${String(size)}.`,
      "Give it a positive size in pixels.",
    );
  }

  if (props.stroke !== undefined && icon.kind === "solid") {
    throw new SceneError(
      "icon() is given a stroke, but its icon is solid, so it has no outline to style.",
      "Drop stroke, or use an outline icon.",
    );
  }

  if (props.draw !== undefined && icon.kind === "solid") {
    throw new SceneError(
      "icon() is given a draw, but its icon is solid, so it has no outline to draw.",
      "Bring it in with motion, such as enter(), or use an outline icon.",
    );
  }
};

const isOutline = (geometry: Geometry): geometry is Model.Geometry => "kind" in geometry;

const scaled = (d: string, by: number): Geometry => {
  const geometry = path.parse(d);

  if (by === 1 || !isOutline(geometry) || geometry.kind !== "path") {
    return geometry;
  }
  const grow = ([x, y]: Vec): Vec => [x * by, y * by];

  return {
    ...geometry,
    contours: geometry.contours.map((contour) => ({
      ...contour,
      start: grow(contour.start),
      curves: contour.curves.map(([a, b, to]): Model.Cubic => [grow(a), grow(b), grow(to)]),
    })),
  };
};

const piece = (
  data: IconData,
  d: string,
  index: number,
  color: Anim<Paint>,
  stroke: StrokeProps,
  by: number,
  draw: Anim<number> | undefined,
): SceneElement =>
  shape({
    key: `piece-${index + 1}`,
    geometry: scaled(d, by),
    fill: data.kind === "outline" ? undefined : color,
    stroke: data.kind === "outline" ? stroke : undefined,
    draw,
  });

/**
 * Draws a Tabler or Lucide icon, or any `{ grid, kind, paths }`, as one `shape()` per path in a `group()`.
 * Outline icons take `stroke` and `draw`; solid icons are filled with `color`.
 */
export const icon = component<IconProps>({
  name: "icon",
  render: (props) => {
    const { icon: data, size = data?.grid, stroke: custom, color, draw, ...placement } = props;

    check(data, size, props);
    const by = size / data.grid;

    const stroke: StrokeProps = {
      paint: color,
      cap: "round",
      join: "round",
      ...custom,
      width: track.map(custom?.width ?? WIDTH, (width) => {
        if (!positive(width)) {
          throw new SceneError(
            `icon() has a stroke width of ${String(width)}.`,
            "Give it a positive width in the icon's own units, such as 2.",
          );
        }

        return width * by;
      }),
    };

    return group(
      placement,
      data.paths.map((d, index) =>
        piece(
          data,
          d,
          index,
          color,
          stroke,
          by,
          isPerPiece(draw) ? draw(index, data.paths.length) : draw,
        ),
      ),
    );
  },
});
