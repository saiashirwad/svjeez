import { SceneError } from "../model/scene-error";
import type { Font } from "../font/font";
import { ringsOf } from "../model/paths";
import type { Box, Contour, Geometry, Vec } from "../model/ir";
import { alongOutline, boundsOfPoints, lengthOf } from "../model/geometry";

export type TextAlign = "start" | "center" | "end";

export interface TextLayoutOptions {
  readonly size: number;
  readonly width?: number;
  readonly lineHeight?: number;
  readonly align?: TextAlign;
  readonly balance?: boolean;
}

export interface TextFitOptions {
  readonly width?: number;
  readonly maxSize?: number;
  readonly minSize?: number;
  readonly lines?: number;
}

export interface TextPiece<S> {
  readonly text: string;
  readonly face: Font;
  readonly style: S;
  /** Extra space after every glyph, in scene units. */
  readonly spacing?: number;
  /** One advance per character, already measured (and already spaced): the font is never read. */
  readonly advances?: ReadonlyArray<number>;
}

export interface LaidRun<S> {
  readonly text: string;
  readonly at: Vec;
  readonly advances: ReadonlyArray<number>;
  readonly face: Font;
  readonly style: S;
  readonly spacing?: number;
  readonly outline?: ReadonlyArray<Contour>;
}

interface LaidLine<S> {
  readonly at: Vec;
  readonly runs: ReadonlyArray<LaidRun<S>>;
}

export interface TextLayout<S = Font> {
  readonly lines: ReadonlyArray<LaidLine<S>>;
  readonly box: Box;
  readonly cuts: ReadonlyArray<number>;
}

export const SHARE: Readonly<Record<TextAlign, number>> = { start: 0, center: 0.5, end: 1 };

const isBlank = (text: string): boolean => /^\s+$/.test(text);

const alike = <S>(a: TextPiece<S>, b: TextPiece<S>): boolean =>
  a.face === b.face && (a.spacing ?? 0) === (b.spacing ?? 0) && !a.advances === !b.advances;

const glue = <S>(a: TextPiece<S>, b: TextPiece<S>): TextPiece<S> => ({
  ...b,
  text: a.text + b.text,
  ...(a.advances && b.advances && { advances: [...a.advances, ...b.advances] }),
});

/** The part of a piece from its `from`th character on, `count` characters long. */
const sliced = <S>(
  piece: TextPiece<S>,
  text: string,
  from: number,
  count: number,
): TextPiece<S> => {
  const { advances, ...rest } = piece;

  return { ...rest, text, ...(advances && { advances: advances.slice(from, from + count) }) };
};

const joined = <S>(parts: ReadonlyArray<TextPiece<S>>, part: TextPiece<S>): Array<TextPiece<S>> => {
  const last = parts.at(-1);

  if (part.text === "") {
    return [...parts];
  }

  if (!last || !alike(last, part)) {
    return [...parts, part];
  }

  if (last.style === part.style || isBlank(part.text)) {
    return [...parts.slice(0, -1), glue(last, { ...part, style: last.style })];
  }

  return isBlank(last.text) ? [...parts.slice(0, -1), glue(last, part)] : [...parts, part];
};

const concat = <S>(
  parts: ReadonlyArray<TextPiece<S>>,
  more: ReadonlyArray<TextPiece<S>>,
): Array<TextPiece<S>> => more.reduce<Array<TextPiece<S>>>(joined, [...parts]);

const textOf = <S>(parts: ReadonlyArray<TextPiece<S>>): string =>
  parts.map((part) => part.text).join("");

const trimmed = <S>(parts: ReadonlyArray<TextPiece<S>>): Array<TextPiece<S>> => {
  const out = [...parts];

  while (out.length > 0) {
    const last = out.at(-1);
    if (!last) {
      break;
    }
    const text = last.text.trimEnd();

    if (text !== "") {
      out[out.length - 1] = sliced(last, text, 0, Array.from(text).length);
      break;
    }

    out.pop();
  }

  return out;
};

const tokens = <S>(paragraph: ReadonlyArray<TextPiece<S>>): Array<Array<TextPiece<S>>> => {
  const out: Array<Array<TextPiece<S>>> = [];

  for (const part of paragraph) {
    let at = 0;

    for (const text of part.text.split(/(\s+)/)) {
      if (text === "") {
        continue;
      }
      const last = out.at(-1);
      // Advance offsets count Unicode code points, matching font measurement.
      const count = Array.from(text).length;
      const piece = sliced(part, text, at, count);

      at += count;

      if (last && isBlank(textOf(last)) === isBlank(text)) {
        out[out.length - 1] = joined(last, piece);
      } else {
        out.push([piece]);
      }
    }
  }

  return out;
};

const cutWord = <S>(
  word: ReadonlyArray<TextPiece<S>>,
  fits: (parts: ReadonlyArray<TextPiece<S>>) => boolean,
): Array<Array<TextPiece<S>>> => {
  const pieces: Array<Array<TextPiece<S>>> = [];
  let piece: Array<TextPiece<S>> = [];

  for (const part of word) {
    Array.from(part.text).forEach((char, at) => {
      const one = sliced(part, char, at, 1);
      const next = joined(piece, one);

      if (piece.length > 0 && !fits(next)) {
        pieces.push(piece);
        piece = [one];
      } else {
        piece = next;
      }
    });
  }

  return [...pieces, piece];
};

const wrap = <S>(
  paragraph: ReadonlyArray<TextPiece<S>>,
  fits: (parts: ReadonlyArray<TextPiece<S>>) => boolean,
  cut: Set<ReadonlyArray<TextPiece<S>>>,
): Array<Array<TextPiece<S>>> => {
  const lines: Array<Array<TextPiece<S>>> = [];
  let line: Array<TextPiece<S>> = [];

  for (const token of tokens(paragraph)) {
    const next = concat(line, token);

    if (fits(next)) {
      line = next;
      continue;
    }

    if (isBlank(textOf(token))) {
      lines.push(line);
      line = [];
      continue;
    }

    if (textOf(line).trim() !== "") {
      lines.push(trimmed(line));
    }
    const pieces = cutWord(token, fits);

    for (const piece of pieces.slice(0, -1)) {
      cut.add(piece);
    }
    lines.push(...pieces.slice(0, -1));
    line = pieces.at(-1) ?? [];
  }

  return [...lines, trimmed(line)];
};

const paragraphs = <S>(pieces: ReadonlyArray<TextPiece<S>>): Array<Array<TextPiece<S>>> => {
  const out: Array<Array<TextPiece<S>>> = [[]];

  for (const piece of pieces) {
    piece.text.split(/\r?\n/).forEach((text, index) => {
      if (index > 0) {
        out.push([]);
      }
      out[out.length - 1] = joined(out.at(-1) ?? [], { ...piece, text });
    });
  }

  return out;
};

/** A piece's advances, one per character: its own, or measured in its font at `size` and spaced. */
export const advancesIn = <S>(
  part: TextPiece<S>,
  size: number,
  where: string,
): ReadonlyArray<number> => {
  if (part.advances) {
    return part.advances;
  }
  const { face, text } = part;

  if (text === "") {
    return [];
  }

  if (!face.measurable) {
    throw new SceneError(
      `${where} sets ${JSON.stringify(text.trim())} in ${face.family} ${face.weight}${face.italic ? " italic" : ""}, a font svjeez can't measure, and gave no advances for it.`,
      "Give the run() its advances: [...], one per character as the browser measured them, or load the font as a TTF or OTF.",
    );
  }

  const spacing = part.spacing ?? 0;

  return face.advances(text, size).map((advance) => advance + spacing);
};

/** One piece set as a run with its baseline's start at `at`, outlined when its font can be. */
export const setRun = <S>(
  part: TextPiece<S>,
  [x, y]: Vec,
  size: number,
  where: string,
): LaidRun<S> => {
  const { text, face, style, spacing } = part;

  const outlined =
    face.outlines && !part.advances
      ? face.path(text, { size, x, y, letterSpacing: spacing ?? 0 })
      : undefined;

  return {
    text,
    at: [x, y],
    advances: outlined
      ? outlined.glyphs.map((glyph, i, all) =>
          i === all.length - 1 ? glyph.advance + (spacing ?? 0) : glyph.advance,
        )
      : advancesIn(part, size, where),
    face,
    style,
    ...(spacing && { spacing }),
    ...(outlined && { outline: ringsOf(outlined.d) }),
  };
};

/** Trailing letter-spacing after the last glyph on a line does not widen the line visually. */
const trailingSpacing = <S>(parts: ReadonlyArray<TextPiece<S>>): number => {
  const part = parts.findLast((piece) => piece.text !== "");
  return !part || part.advances ? 0 : (part.spacing ?? 0);
};

const measureLine = <S>(
  parts: ReadonlyArray<TextPiece<S>>,
  size: number,
  where: string,
): number => {
  const total = parts.reduce(
    (sum, part) => sum + advancesIn(part, size, where).reduce((a, b) => a + b, 0),
    0,
  );

  return Math.max(0, total - trailingSpacing(parts));
};

const wrapAll = <S>(
  paras: ReadonlyArray<ReadonlyArray<TextPiece<S>>>,
  width: number | undefined,
  size: number,
  where: string,
) => {
  const fits = (parts: ReadonlyArray<TextPiece<S>>): boolean =>
    width === undefined || measureLine(parts, size, where) <= width;

  const cut = new Set<ReadonlyArray<TextPiece<S>>>();
  const broken = paras.flatMap((paragraph) => wrap(paragraph, fits, cut));

  return { broken, cut };
};

/** Binary-searches the largest static font size in `[minSize, maxSize]` fitting `width` and `lines`. */
export const fitSizeForRuns = <S>(
  pieces: ReadonlyArray<TextPiece<S>>,
  where: string,
  {
    width,
    maxSize,
    minSize = 1,
    lines: maxLines = 1,
  }: Required<Pick<TextFitOptions, "width" | "maxSize">> & TextFitOptions,
): number => {
  if (!(width > 0 && Number.isFinite(width))) {
    throw new SceneError(`${where} fit needs a positive width, got ${width}.`);
  }

  if (!(maxSize > 0 && Number.isFinite(maxSize))) {
    throw new SceneError(`${where} fit needs a positive maxSize, got ${maxSize}.`);
  }

  if (!(minSize > 0 && Number.isFinite(minSize)) || minSize > maxSize) {
    throw new SceneError(
      `${where} fit needs minSize between 0 and maxSize (${maxSize}), got ${minSize}.`,
    );
  }

  if (!Number.isInteger(maxLines) || maxLines < 1) {
    throw new SceneError(`${where} fit needs lines of 1 or more, got ${maxLines}.`);
  }

  const paras = paragraphs(pieces);

  const ok = (size: number): boolean => {
    const { broken, cut } = wrapAll(paras, maxLines > 1 ? width : undefined, size, where);

    return (
      cut.size === 0 &&
      broken.length <= maxLines &&
      broken.every((parts) => measureLine(parts, size, where) <= width)
    );
  };

  if (ok(maxSize)) {
    return maxSize;
  }

  if (!ok(minSize)) {
    return minSize;
  }

  let lo = minSize;
  let hi = maxSize;

  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;

    if (ok(mid)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return Math.floor(lo * 100) / 100;
};

export const layoutRuns = <S>(
  base: Font,
  pieces: ReadonlyArray<TextPiece<S>>,
  where: string,
  { size, width, lineHeight, align = "start", balance = false }: TextLayoutOptions,
): TextLayout<S> => {
  if (!(size > 0 && Number.isFinite(size))) {
    throw new SceneError(`${where} needs a positive size, got ${size}.`);
  }

  if (width !== undefined && !(width > 0 && Number.isFinite(width))) {
    throw new SceneError(`${where} needs a positive width to wrap to, got ${width}.`);
  }

  if (lineHeight !== undefined && !(lineHeight > 0 && Number.isFinite(lineHeight))) {
    throw new SceneError(`${where} needs a positive lineHeight, got ${lineHeight}.`);
  }
  const share = SHARE[align];

  if (share === undefined) {
    throw new SceneError(
      `${where} takes align "start", "center" or "end", got "${String(align)}".`,
    );
  }
  const { ascent, descent, lineGap } = base.metrics;
  const step = (lineHeight ?? ascent + descent + lineGap) * size;
  const paras = paragraphs(pieces);
  const wrapped = wrapAll(paras, width, size, where);
  const { cut } = wrapped;
  let { broken } = wrapped;

  if (balance && width !== undefined && broken.length > 1 && cut.size === 0) {
    const targetLines = broken.length;
    let lo = 0;
    let hi = width;
    let best = broken;

    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      const trial = wrapAll(paras, mid, size, where);

      if (trial.cut.size === 0 && trial.broken.length <= targetLines) {
        best = trial.broken;
        hi = mid;
      } else {
        lo = mid;
      }
    }

    broken = best;
  }

  const measured = broken.map((parts) => ({ parts, width: measureLine(parts, size, where) }));
  const column = width ?? Math.max(0, ...measured.map((line) => line.width));
  const faces = new Set([base, ...broken.flatMap((parts) => parts.map((part) => part.face))]);
  const top = Math.max(...[...faces].map((face) => face.metrics.ascent)) * size;
  const bottom = Math.max(...[...faces].map((face) => face.metrics.descent)) * size;

  const lines = measured.map(({ parts, width: measuredWidth }, index): LaidLine<S> => {
    const start = (column - measuredWidth) * share;
    const y = top + index * step;
    let x = start;

    const runs = parts.map((part): LaidRun<S> => {
      const run = setRun(part, [x, y], size, where);

      x += run.advances.reduce((a, b) => a + b, 0);

      return run;
    });

    return { at: [start, y], runs };
  });

  return {
    lines,
    box: { x: 0, y: 0, width: column, height: (lines.length - 1) * step + top + bottom },
    cuts: broken.flatMap((line, index) => (cut.has(line) ? [index] : [])),
  };
};

/** Sets a laid-out single line along an outline: each run starts where the path is, and the box wraps every glyph. */
export const setAlong = <S>(
  layout: TextLayout<S>,
  path: Geometry,
  start: number,
  align: TextAlign,
): TextLayout<S> => {
  const [line] = layout.lines;
  const begin = start * lengthOf(path) - SHARE[align] * layout.box.width;
  const ascent = line?.at[1] ?? 0;
  const descent = layout.box.height - ascent;
  const corners: Array<Vec> = [];

  const runs = (line?.runs ?? []).map((run): LaidRun<S> => {
    let distance = begin + run.at[0];
    const { point } = alongOutline(path, distance);

    for (const advance of run.advances) {
      const { point: middle, angle } = alongOutline(path, distance + advance / 2);
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];

      const glyph: Array<Vec> = [
        [-advance / 2, -ascent],
        [advance / 2, -ascent],
        [advance / 2, descent],
        [-advance / 2, descent],
      ];

      for (const [u, v] of glyph) {
        corners.push([middle[0] + u * cos - v * sin, middle[1] + u * sin + v * cos]);
      }
      distance += advance;
    }

    const { outline: _flat, ...placed } = run;

    return { ...placed, at: point };
  });

  return {
    lines: [{ at: runs[0]?.at ?? [0, 0], runs }],
    box: corners.length > 0 ? boundsOfPoints(corners) : { x: 0, y: 0, width: 0, height: 0 },
    cuts: [],
  };
};
