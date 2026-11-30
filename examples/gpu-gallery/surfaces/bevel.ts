import { polygon, shape } from "svjeez";
import type { Color } from "svjeez";

/**
 * A mitred frame of width `t` around the box (x, y, w, h), as four lit planes: light on top, then left, right and
 * bottom in the given colours. Lit from the top left, it reads as raised moulding or, with colours swapped, as a recess.
 */
export const bevel = (
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
  [top, left, right, bottom]: readonly [Color, Color, Color, Color],
) => [
  shape({
    geometry: polygon([
      [x, y],
      [x + w, y],
      [x + w - t, y + t],
      [x + t, y + t],
    ]),
    fill: top,
  }),
  shape({
    geometry: polygon([
      [x, y],
      [x + t, y + t],
      [x + t, y + h - t],
      [x, y + h],
    ]),
    fill: left,
  }),
  shape({
    geometry: polygon([
      [x + w, y],
      [x + w, y + h],
      [x + w - t, y + h - t],
      [x + w - t, y + t],
    ]),
    fill: right,
  }),
  shape({
    geometry: polygon([
      [x, y + h],
      [x + t, y + h - t],
      [x + w - t, y + h - t],
      [x + w, y + h],
    ]),
    fill: bottom,
  }),
];
