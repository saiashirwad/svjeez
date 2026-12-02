import type { Vec, Font, FontFamily, FontValue } from "svjeez";

import { SceneError } from "svjeez/render";
import { sourceLines } from "./highlight.ts";

/** What sets where code's characters land: the same props `code()` takes, and where it is placed. */
export interface CodeStyle {
  readonly font: FontValue;
  readonly size: number;
  readonly lineHeight?: number;
  readonly tabSize?: number;
  /** The `code()`'s `at`, so the boxes come out in the coordinates it is placed in; with `anchor`, where that point of `bounds` lands instead. Default [0, 0]. */
  readonly at?: Vec;
  /** The point of the block's `bounds` that `at` names, as fractions of its width and height: [0.5, 0] centers it on `at` horizontally. Left out, `at` is the `code()`'s own `at`. */
  readonly anchor?: readonly [number, number];
}

/** A character range's cell: `at` is its top-left corner, `size` its width and height. */
export interface CodeBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly at: Vec;
  readonly size: Vec;
  readonly center: Vec;
}

/** Where code's characters are, with lines counted from 1 like the line numbers a code panel shows, and columns from 0 like string indices. */
export interface CodeLayout {
  /** The source's lines, tabs expanded, as `code()` draws them. */
  readonly lines: ReadonlyArray<string>;
  /** The block's top-left corner once `anchor` is applied: give it to `code()` as `at`. */
  readonly origin: Vec;
  /** The whole block: its widest line by every line's cell, the box `anchor` is measured on. */
  readonly bounds: CodeBox;
  /** The top-left corner of column `col`'s cell on `line` (the first line is 1). */
  point(line: number, col?: number): Vec;
  /** The cells of columns `from` up to (not including) `to` on `line`; the whole line by default. */
  box(line: number, from?: number, to?: number): CodeBox;
  /** The cells of the `occurrence`-th (from 0) place `text` appears in the source, on one line. */
  find(text: string, occurrence?: number): CodeBox;
}

const isFamily = (font: FontValue): font is FontFamily => "faces" in font;

export const faceOf = (font: FontValue): Font => (isFamily(font) ? font.face() : font);

export const checkStyle = (
  { size, lineHeight = 1.5 }: Pick<CodeStyle, "size" | "lineHeight">,
  where: string,
): void => {
  if (!(size > 0 && Number.isFinite(size))) {
    throw new SceneError(`${where} needs a positive size, got ${size}.`);
  }

  if (!(lineHeight > 0 && Number.isFinite(lineHeight))) {
    throw new SceneError(`${where} needs a positive lineHeight, got ${lineHeight}.`);
  }
};

const boxOf = (x: number, y: number, width: number, height: number): CodeBox => ({
  x,
  y,
  width,
  height,
  at: [x, y],
  size: [width, height],
  center: [x + width / 2, y + height / 2],
});

/**
 * Lays out `source` the way `code()` with this style does, so a highlight, a cursor or an arrow lands on a character range
 * with the font's real advances. Each line's cell is `lineHeight` × `size` tall, centered on its text, so cells tile with no gap.
 */
export const codeLayout = (
  source: string,
  { font, size, lineHeight = 1.5, tabSize = 2, at = [0, 0], anchor }: CodeStyle,
): CodeLayout => {
  checkStyle({ size, lineHeight }, "codeLayout()");

  for (const [name, point] of [
    ["at", at],
    ["anchor", anchor],
  ] as const) {
    if (point !== undefined && !(point.length === 2 && point.every(Number.isFinite))) {
      throw new SceneError(`codeLayout() needs ${name} to be a finite point.`);
    }
  }
  const lines = sourceLines(source, tabSize);
  const face = faceOf(font);
  const { ascent, descent } = face.metrics;
  const pitch = lineHeight * size;
  const width = Math.max(0, ...lines.map((text) => face.measure(text, size)));
  const height = lines.length * pitch;
  const lift = ((ascent + descent) * size - pitch) / 2;
  // With no anchor, `at` is the `code()`'s own `at`; an anchor is a point of the cells' bounds, which start `lift` from it.
  const left = anchor ? at[0] - anchor[0] * width : at[0];
  const top = anchor ? at[1] - anchor[1] * height - lift : at[1];

  const checked = (line: number, col: number, where: string): string => {
    const text = lines[line - 1];

    if (text === undefined || !Number.isInteger(line)) {
      throw new SceneError(
        `${where} asks for line ${line}, but the code has lines 1 to ${lines.length}.`,
        "Lines count from 1, like the line numbers a code panel shows.",
      );
    }

    if (!Number.isInteger(col) || col < 0 || col > text.length) {
      throw new SceneError(
        `${where} asks for column ${col} of line ${line}, which has columns 0 to ${text.length}.`,
        "Columns count from 0, like string indices, after tabs become spaces.",
      );
    }

    return text;
  };

  const point = (line: number, col = 0): Vec => {
    const text = checked(line, col, "point()");

    return [left + face.measure(text.slice(0, col), size), top + (line - 1) * pitch + lift];
  };

  const box = (line: number, from = 0, to?: number): CodeBox => {
    const end = to ?? lines[line - 1]?.length ?? 0;

    checked(line, from, "box()");
    const text = checked(line, end, "box()");

    if (end < from) {
      throw new SceneError(
        `box() asks for columns ${from} to ${end}; the end comes before the start.`,
      );
    }
    const [x, y] = point(line, from);

    return boxOf(x, y, face.measure(text.slice(from, end), size), pitch);
  };

  const find = (text: string, occurrence = 0): CodeBox => {
    if (text === "" || text.includes("\n")) {
      throw new SceneError(
        `find() looks for text on one line, got ${JSON.stringify(text)}.`,
        "Find each line's part on its own, or use box() for a line.",
      );
    }

    const hits = lines.flatMap((content, line) => {
      const cols: Array<[number, number]> = [];

      for (let col = content.indexOf(text); col !== -1; col = content.indexOf(text, col + 1)) {
        cols.push([line + 1, col]);
      }

      return cols;
    });

    const hit = hits[occurrence];

    if (hit === undefined) {
      throw new SceneError(
        `find() looks for ${JSON.stringify(text)} number ${occurrence}, but the code has it ${hits.length} time${hits.length === 1 ? "" : "s"}.`,
        "Occurrences count from 0.",
      );
    }

    return box(hit[0], hit[1], hit[1] + text.length);
  };

  return {
    lines,
    origin: [left, top],
    bounds: boxOf(left, top + lift, width, height),
    point,
    box,
    find,
  };
};
