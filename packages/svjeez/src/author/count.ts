import { SceneError } from "../model/scene-error";
import { blendNumber, valueAt } from "../model/sample";
import { isLane } from "../model/lane";
import type { Seconds } from "../model/time";
import type {
  Animated,
  Box,
  Geometry,
  SceneNode,
  TextLine,
  TextNode,
  TextRun,
  Vec,
} from "../model/ir";
import type { Anim, Track } from "./track";
import type { Derived } from "./derived";
import type { SceneElement, TextChild } from "./nodes";
import { layoutRuns } from "./text";
import { isTyped } from "./typed";
import type { Built, Typed } from "./typed";
import { linesOf as plainLines, metricsOf, paintsIn, placed, widthOf } from "./live";
import type { Piece, RunLook } from "./live";
import { isArray, isObject } from "../model/guards";

/** How a number is written: any function from the number to its text. */
export type NumberFormat = (value: number) => string;

export interface CountOptions {
  /** How the number is written at each moment (default `numeral()`). */
  readonly format?: NumberFormat;
  /** The most times per second (Hz) the number may change, default 30. Between changes it holds, so a fast climb skips values; it never skips or delays the track's end value, which shows from the moment the track reaches it. */
  readonly rate?: number;
}

export interface NumeralOptions {
  readonly decimals?: number;
  readonly separator?: string;
  readonly point?: string;
  readonly pad?: number;
  /** Written before the number and its sign, as in `prefix: "$"` for "$1,200" and "$-3". */
  readonly prefix?: string;
  /** Written after the number, as in `suffix: " km"` for "12.84 km". */
  readonly suffix?: string;
}

export interface Count {
  readonly kind: "count";
  readonly value: Anim<number>;
  readonly format: NumberFormat;
  readonly rate: number;
}

/** What a `text()` holds: strings, runs, count()s and typed()s, or a string track alone. */
export type TextContent = TextChild | Track<string> | ReadonlyArray<TextContent>;

export const count = (value: Anim<number>, options: CountOptions = {}): Count => ({
  kind: "count",
  value,
  format: options.format ?? numeral(),
  rate: options.rate ?? 30,
});

export const isCount = (value: TextContent | Item): value is Count =>
  typeof value === "object" && value !== null && "kind" in value && value.kind === "count";

const DIGITS = "0123456789";

const whole = (value: number, from: number, to: number): boolean =>
  Number.isInteger(value) && value >= from && value <= to;

const mark = (value: string): boolean =>
  // eslint-disable-next-line typescript/no-misused-spread -- A count separator is one Unicode code point, matching the font's glyph lookup.
  [...value].length === 1 && !DIGITS.includes(value) && value !== "-" && !/\s/.test(value);

/** The rate of a count(), checked, naming the `text()` it sits in. */
export const rateOf = ({ rate }: Count, where: string): number => {
  if (!(rate > 0 && Number.isFinite(rate))) {
    throw new SceneError(
      `count() in ${where} needs a positive rate, the most times a second the number changes, got ${rate}.`,
    );
  }

  return rate;
};

/** The built-in format: rounded to `decimals`, thousands grouped, integer digits zero-padded to `pad`. */
export const numeral = (options: NumeralOptions = {}): NumberFormat => {
  const { decimals = 0, separator = ",", point = ".", pad = 1, prefix = "", suffix = "" } = options;

  if (!whole(decimals, 0, 10)) {
    throw new SceneError(`numeral() takes decimals from 0 to 10, got ${decimals}.`);
  }

  if (!whole(pad, 1, 20)) {
    throw new SceneError(`numeral() takes a pad of 1 to 20 digits, got ${pad}.`);
  }

  if (separator !== "" && separator !== " " && !mark(separator)) {
    throw new SceneError(
      `numeral() groups thousands with one character that isn't a digit or a minus sign, got ${JSON.stringify(separator)}.`,
      'Write separator="," or separator=" ", or separator="" for none.',
    );
  }

  if (!mark(point)) {
    throw new SceneError(
      `numeral() marks its decimals with one character that isn't a digit or a minus sign, got ${JSON.stringify(point)}.`,
    );
  }

  if (point === separator) {
    throw new SceneError(
      `numeral() marks its decimals with ${JSON.stringify(point)} and groups thousands with it too, so the two can't be told apart.`,
      `Give it another separator, as in { point: ${JSON.stringify(point)}, separator: ${JSON.stringify(point === "." ? "," : ".")} }.`,
    );
  }

  return (value) => {
    const [int = "", frac] = Math.abs(value).toFixed(decimals).split(".");
    const digits = int.padStart(pad, "0");
    const grouped = separator ? digits.replaceAll(/\B(?=(\d{3})+$)/g, separator) : digits;
    const body = frac === undefined ? grouped : `${grouped}${point}${frac}`;

    return `${prefix}${value < 0 && /[1-9]/.test(body) ? `-${body}` : body}${suffix}`;
  };
};

export const isWords = (content: TextContent): content is string | number =>
  typeof content === "string" || typeof content === "number";

export const isElement = (content: TextContent): content is SceneElement =>
  isObject(content) && !isArray(content) && !isCount(content) && !isTyped(content);

/** One piece of a `text()`'s content once it is flattened. */
export type Item = string | Count | Typed | Track<string> | Derived<string> | SceneElement;

/** A `text()`'s content as one list: its strings, elements, count()s and typed()s, in order. */
export const flatten = (content: TextContent): Array<Item> => {
  if (content === undefined || content === null || content === false) {
    return [];
  }

  if (isArray(content)) {
    return content.flatMap(flatten);
  }

  if (isWords(content)) {
    return [String(content)];
  }

  return [content];
};

export interface Tick {
  readonly t: Seconds;
  readonly text: string;
}

const FINE = 1 / 1000;

const later = (t: Seconds): Seconds => Math.ceil(t * 1e4 - 1e-6) / 1e4;

export const ticksOf = (
  value: Animated<number>,
  duration: Seconds,
  format: NumberFormat,
  rate: number,
  where: string,
): Array<Tick> => {
  const show = (t: Seconds): string => {
    const at = valueAt(value, t, blendNumber);

    if (!Number.isFinite(at)) {
      throw new SceneError(
        `count() in ${where} reads ${at} at ${Math.round(t * 1000) / 1000}s, which isn't a number it can show.`,
      );
    }

    const text = format(at);

    if (!text) {
      throw new SceneError(
        `count() in ${where} formats ${at} as ${JSON.stringify(text)} at ${Math.round(t * 1000) / 1000}s, and a format must return some text.`,
      );
    }

    return text;
  };

  if (!isLane(value)) {
    return [{ t: 0, text: show(0) }];
  }

  const last = value.keys.at(-1);
  if (!last) {
    throw new SceneError("A counting track needs at least one key.");
  }
  return settled(changesOf(show, duration, 1 / rate), last.t);
};

/** The rate limit may push the end value past the moment its track reaches it; pull it back to that moment. */
const settled = (ticks: Array<Tick>, end: Seconds): Array<Tick> => {
  const last = ticks.at(-1);

  if (!last || !(end > 0) || last.t <= end) {
    return ticks;
  }
  const kept = ticks.filter((tick) => tick.t < end);

  return kept.at(-1)?.text === last.text ? kept : [...kept, { t: end, text: last.text }];
};

/** Each time what `show` shows changes in the scene's `duration`, at most once every `gap` seconds. */
export const changesOf = (
  show: (t: Seconds) => string,
  duration: Seconds,
  gap: Seconds,
): Array<Tick> => {
  let lastTick: Tick = { t: 0, text: show(0) };
  const ticks: Array<Tick> = [lastTick];
  let t = later(gap);

  while (t < duration) {
    const last = lastTick.text;

    if (show(t) !== last) {
      lastTick = { t, text: show(t) };
      ticks.push(lastTick);
      t = later(t + gap);
      continue;
    }

    let [a, b] = [t, t + FINE];

    while (b < duration && show(b) === last) {
      [a, b] = [b, b + FINE];
    }

    if (b >= duration) {
      break;
    }

    for (let i = 0; i < 24; i++) {
      const mid = (a + b) / 2;

      if (show(mid) === last) {
        a = mid;
      } else {
        b = mid;
      }
    }

    const at = later(b);

    if (at >= duration) {
      break;
    }
    lastTick = { t: at, text: show(at) };
    ticks.push(lastTick);
    t = later(at + gap);
  }

  const final = show(duration - FINE / 10);
  const last = lastTick;

  if (final === last.text) {
    return ticks;
  }
  const at = Math.min(later(last.t + gap), Math.floor((duration - FINE) * 1e4) / 1e4);

  if (at > last.t) {
    return [...ticks, { t: at, text: final }];
  }

  return [...ticks.slice(0, -1), { t: last.t, text: final }];
};

export interface CountLook {
  readonly key: string;
  readonly where: string;
  readonly size: number;
  /** How the digits are drawn. */
  readonly look: RunLook;
  /** What is drawn before the number, and after it, as it moves. */
  readonly lead: ReadonlyArray<Piece>;
  readonly trail: ReadonlyArray<Piece>;
}

const sum = (values: ReadonlyArray<number>): number =>
  values.reduce((total, each) => total + each, 0);

/**
 * A counting part of a text as nodes: a column of digits for each place, each a strip that rolls to the digit it shows,
 * clipped to the line. The words before and after the number sit in the same group and move with it as it grows.
 */
export const countSegment = (
  { key, where, size, look, lead, trail }: CountLook,
  ticks: ReadonlyArray<Tick>,
): Built => {
  const { font, face } = look;
  const width = (text: string): number => font.measure(text, size);

  const laid = (text: string) =>
    layoutRuns(font, [{ text, face: font, style: undefined }], where, { size });

  const { top, height } = metricsOf([look], size, where);
  const step = Math.ceil(height + size / 2);

  // eslint-disable-next-line typescript/no-misused-spread -- Measure each decimal digit's glyph separately.
  const digit = Math.max(...[...DIGITS].map(width));
  const texts = [...new Set(ticks.map((tick) => tick.text))];
  // eslint-disable-next-line typescript/no-misused-spread -- Counting columns use font code points, preserving surrogate pairs when reversing.
  const reversed = new Map(texts.map((text) => [text, [...text].reverse()]));
  const characters = (text: string): Array<string> => {
    const chars = reversed.get(text);
    if (!chars) {
      throw new SceneError(`count() in ${where} has no tick for ${JSON.stringify(text)}.`);
    }
    return chars;
  };
  const columns = Math.max(...texts.map((text) => characters(text).length));

  const strips = Array.from({ length: columns }, (_, j) =>
    [...new Set(texts.flatMap((text) => characters(text)[j] ?? []))].sort(),
  );

  const widths = strips.map((chars) =>
    Math.max(
      ...chars.map((char) => (/[0-9-]/.test(char) ? Math.max(digit, width(char)) : width(char))),
    ),
  );

  const [before, after] = [widthOf(lead, size, where), widthOf(trail, size, where)];
  const full = before + sum(widths) + after;
  const right = full - after;

  const lefts = widths.map((_, j) => right - sum(widths.slice(0, j + 1)));
  const numberWidth = (text: string): number => sum(widths.slice(0, characters(text).length));

  /** How far the number group moves left, so the number starts where the words before it end. */
  const shift = (text: string): number => -(sum(widths) - numberWidth(text));

  const node = (at: Animated<Vec>): SceneNode => {
    const box: Box = { x: 0, y: 0, width: full, height };
    const paint = paintsIn(box)(look);

    const part = (
      name: string,
      lines: ReadonlyArray<TextLine>,
      to: Animated<Vec>,
      own: Box,
    ): TextNode => ({
      kind: "text",
      key: `${key}/${name}`,
      box: own,
      at: to,
      origin: [0, 0],
      layers: [],
      effects: [],
      size,
      lines,
    });

    const linesOf = (text: string, y: number, dx: number): Array<TextLine> =>
      laid(text).lines.map((line) => ({
        at: [line.at[0] + dx, line.at[1] + y],
        runs: line.runs.map((run): TextRun => ({
          text: run.text,
          at: [run.at[0] + dx, run.at[1] + y],
          advances: run.advances,
          face,
          fill: paint,
          ...(run.outline && { outline: run.outline }),
        })),
      }));

    const digits = strips.flatMap((chars, j) => {
      if (!chars.some((char) => char.trim())) {
        return [];
      }
      const left = lefts[j];
      const columnWidth = widths[j];
      if (left === undefined || columnWidth === undefined) {
        throw new SceneError(`count() in ${where} has no layout for digit column ${j}.`);
      }

      const lines = chars.flatMap((char, r) =>
        char.trim() ? linesOf(char, r * step, left + (columnWidth - width(char)) / 2) : [],
      );

      const to = placed(ticks, ({ text }) => {
        const char = characters(text)[j];

        return [0, -(char === undefined ? chars.length : chars.indexOf(char)) * step];
      });

      return [
        part(String(j), lines, to, {
          x: left,
          y: 0,
          width: columnWidth,
          height: (chars.length - 1) * step + height,
        }),
      ];
    });

    const around = (
      name: string,
      pieces: ReadonlyArray<Piece>,
      x: number,
      to: Animated<Vec>,
      w: number,
    ) =>
      pieces.some((piece) => piece.text.trim())
        ? [
            part(name, plainLines(pieces, [x, 0], size, where, paintsIn(box)), to, {
              x,
              y: 0,
              width: w,
              height,
            }),
          ]
        : [];

    const words = [
      ...around("before", lead, 0, [0, 0], before),
      ...around(
        "after",
        trail,
        right,
        placed(ticks, ({ text }) => [shift(text), 0]),
        after,
      ),
    ];

    const [across, down] = [size, size / 4];

    const clip: Geometry = {
      kind: "points",
      points: [
        [-across, -down],
        [full + across, -down],
        [full + across, height + down],
        [-across, height + down],
      ],
      closed: true,
    };

    return {
      kind: "group",
      key: `${key}/digits`,
      box,
      at,
      origin: [0, 0],
      layers: [],
      effects: [],
      clip,
      children: [
        {
          kind: "group",
          key: `${key}/number`,
          box,
          at: placed(ticks, ({ text }) => [shift(text), 0]),
          origin: [0, 0],
          layers: [],
          effects: [],
          children: digits.reverse(),
        },
        ...words,
      ],
    };
  };

  return {
    top,
    height,
    spare: 0,
    ticks,
    width: (text) => before + numberWidth(text) + after,
    shown: (text) =>
      [...lead, { text, look, spacing: 0 }, ...trail].map((piece) => piece.text).join(""),
    node,
  };
};
