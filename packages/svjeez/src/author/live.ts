import { SceneError } from "../model/scene-error";
import type { Font } from "../font/font";
import { ease } from "../model/time";
import type { Seconds } from "../model/time";
import type { Animated, Box, Face, Key, Paint, TextLine, TextRun, Vec } from "../model/ir";
import { advancesIn, layoutRuns, setRun } from "./text";

/** How one style of text is drawn: its face, and its fill and opacity as the scene animates them. */
export interface RunLook {
  readonly face: Face;
  readonly font: Font;
  readonly fill: (box: Box) => Animated<Paint>;
  readonly opacity?: Animated<number>;
}

/** One styled stretch of the words a counting or typing `text()` draws on its line. */
export interface Piece {
  readonly text: string;
  readonly look: RunLook;
  readonly spacing: number;
  readonly advances?: ReadonlyArray<number>;
}

const textOf = ({ text, look, spacing, advances }: Piece) => ({
  text,
  face: look.font,
  style: undefined,
  spacing,
  ...(advances && { advances }),
});

/** Pieces with their empty ones dropped and neighbours of one look joined, so they are measured and drawn as one run. */
export const joined = (pieces: ReadonlyArray<Piece>): Array<Piece> => {
  const out: Array<Piece> = [];

  for (const piece of pieces) {
    const last = out.at(-1);

    if (piece.text === "") {
      continue;
    }

    if (
      last &&
      last.look === piece.look &&
      last.spacing === piece.spacing &&
      !last.advances &&
      !piece.advances
    ) {
      out[out.length - 1] = { ...last, text: last.text + piece.text };
    } else {
      out.push(piece);
    }
  }

  return out;
};

/** How wide the pieces are side by side, in scene units. */
export const widthOf = (pieces: ReadonlyArray<Piece>, size: number, where: string): number =>
  joined(pieces).reduce(
    (sum, piece) => sum + advancesIn(textOf(piece), size, where).reduce((a, b) => a + b, 0),
    0,
  );

/** The pieces as the runs of one line whose baseline starts at `[x, y]`. */
export const runsOf = (
  pieces: ReadonlyArray<Piece>,
  [x, y]: Vec,
  size: number,
  where: string,
  paint: (look: RunLook) => Animated<Paint>,
): Array<TextRun> => {
  let at = x;

  return joined(pieces).map((piece) => {
    const run = setRun(textOf(piece), [at, y], size, where);

    at += run.advances.reduce((a, b) => a + b, 0);

    return {
      text: run.text,
      at: run.at,
      advances: run.advances,
      ...(piece.spacing && { letterSpacing: piece.spacing }),
      face: piece.look.face,
      fill: paint(piece.look),
      ...(piece.look.opacity !== undefined && { opacity: piece.look.opacity }),
      ...(run.outline && { outline: run.outline }),
    };
  });
};

export interface Metrics {
  readonly top: number;
  readonly height: number;
}

/** The pieces laid out as plain text is, on one line, moved by `[dx, dy]`: what a text() with nothing counting or typing draws. */
export const linesOf = (
  pieces: ReadonlyArray<Piece>,
  [dx, dy]: Vec,
  size: number,
  where: string,
  paint: (look: RunLook) => Animated<Paint>,
): Array<TextLine> => {
  const [first] = pieces;

  if (!first) {
    return [];
  }

  const laid = layoutRuns(
    first.look.font,
    pieces.map(({ text, look, spacing, advances }) => ({
      text,
      face: look.font,
      style: look,
      spacing,
      ...(advances && { advances }),
    })),
    where,
    { size },
  );

  return laid.lines.map((line) => ({
    at: [line.at[0] + dx, line.at[1] + dy],
    runs: line.runs.map(({ text, at, advances, style, spacing, outline }): TextRun => ({
      text,
      at: [at[0] + dx, at[1] + dy],
      advances,
      ...(spacing && { letterSpacing: spacing }),
      face: style.face,
      fill: paint(style),
      ...(style.opacity !== undefined && { opacity: style.opacity }),
      ...(outline && { outline }),
    })),
  }));
};

/** The baseline of a line set in these looks, and how tall it stands from the top of its tallest to the foot of its lowest. */
export const metricsOf = (looks: ReadonlyArray<RunLook>, size: number, where: string): Metrics => {
  const found = [...new Set(looks.map((look) => look.font))].map((font) => {
    const probe = layoutRuns(font, [{ text: "0", face: font, style: undefined }], where, { size });
    const [line] = probe.lines;

    if (!line) {
      throw new SceneError(`${where} could not lay out a digit to measure its line.`);
    }

    return { top: line.at[1], height: probe.box.height };
  });

  const top = Math.max(...found.map((each) => each.top));

  return { top, height: Math.max(...found.map((each) => top - each.top + each.height)) };
};

/** The fills of looks drawn in `box`, each made once. */
export const paintsIn = (box: Box): ((look: RunLook) => Animated<Paint>) => {
  const made = new Map<RunLook, Animated<Paint>>();

  return (look) => {
    const { fill } = look;
    const known = made.get(look) ?? fill(box);

    made.set(look, known);

    return known;
  };
};

const rounded = (n: number): number => Math.round(n * 1000) / 1000 || 0;

/** A position that steps with the ticks, held between them. */
export const placed = <T extends { readonly t: Seconds }>(
  ticks: ReadonlyArray<T>,
  place: (tick: T) => Vec,
): Animated<Vec> => {
  const keys: Array<Key<Vec>> = [];

  for (const tick of ticks) {
    const [x, y] = place(tick);
    const value: Vec = [rounded(x), rounded(y)];
    const last = keys.at(-1);

    if (last && last.value[0] === value[0] && last.value[1] === value[1]) {
      continue;
    }
    keys.push(last ? { t: tick.t, value, ease: ease.hold } : { t: tick.t, value });
  }

  const [first, second, ...rest] = keys;
  if (!first) {
    throw new SceneError("A live position needs at least one tick.");
  }

  return second ? { kind: "lane", keys: [first, second, ...rest] } : first.value;
};
