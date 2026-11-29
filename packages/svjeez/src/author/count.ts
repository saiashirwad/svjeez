import { SceneError } from "../model/scene-error";
import type { Font } from "../font/font";
import { blendNumber, valueAt } from "../model/sample";
import { isLane } from "../model/lane";
import { ease } from "../model/time";
import type { Seconds } from "../model/time";
import type {
  Animated,
  Box,
  Face,
  Geometry,
  Key,
  Paint,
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
import type { TextAlign } from "./text";
import { isTyped } from "./typed";
import type { Typed } from "./typed";
import { isArray, isObject, isString } from "../model/guards";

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

/** What a `text()` holds: strings and runs; a count(), typed() or string track, alone; or a list of these. */
export type TextContent = TextChild | Count | Typed | Track<string> | ReadonlyArray<TextContent>;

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

export interface Counting {
  readonly before: string;
  readonly count: Count;
  readonly after: string;
}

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

export const countingIn = (content: TextContent, where: string): Counting | undefined => {
  const items = flatten(content);
  const counts = items.filter(isCount);
  const [count] = counts;

  if (!count) {
    return undefined;
  }

  if (counts.length > 1) {
    throw new SceneError(
      `${where} holds ${counts.length} count()s, and a text() counts one number.`,
      'Give each number a text() of its own, side by side in a stack({ direction: "row" }).',
    );
  }

  if (items.some(isTyped)) {
    throw new SceneError(
      `${where} both counts and types. A text() does one or the other.`,
      "Style the whole text(), or put the styled words in a text() beside it.",
    );
  }

  if (items.some((item) => !isString(item) && !isCount(item))) {
    throw new SceneError(
      `${where} counts, so it holds strings around its count() and no run()s.`,
      "Style the whole text(), or put the styled words in a text() beside it.",
    );
  }
  const at = items.indexOf(count);
  const [before, after] = [items.slice(0, at).join(""), items.slice(at + 1).join("")];

  if (/\n/.test(before + after)) {
    throw new SceneError(
      `${where} counts, and a counting text() draws one line, but its words hold a line break.`,
      "Put the other lines in a text() of their own.",
    );
  }

  return { before, count, after };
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
  readonly font: Font;
  readonly face: Face;
  readonly size: number;
  readonly align: TextAlign;
  readonly fill: (box: Box) => Animated<Paint>;
}

export interface Counted {
  readonly box: Box;
  readonly baseline: number;
  readonly node: SceneNode;
}

const rounded = (n: number): number => Math.round(n * 1000) / 1000 || 0;

const sum = (values: ReadonlyArray<number>): number =>
  values.reduce((total, each) => total + each, 0);

/** A position that steps with the text shown, held between ticks. */
export const placed = (ticks: ReadonlyArray<Tick>, place: (text: string) => Vec): Animated<Vec> => {
  const keys: Array<Key<Vec>> = [];

  for (const { t, text } of ticks) {
    const [x, y] = place(text);
    const value: Vec = [rounded(x), rounded(y)];
    const last = keys.at(-1);

    if (last && last.value[0] === value[0] && last.value[1] === value[1]) {
      continue;
    }
    keys.push(last ? { t, value, ease: ease.hold } : { t, value });
  }

  const [first, second, ...rest] = keys;
  if (!first) {
    throw new SceneError("A counting position needs at least one tick.");
  }

  return second ? { kind: "lane", keys: [first, second, ...rest] } : first.value;
};

export const countedNodes = (
  look: CountLook,
  { before, after }: Counting,
  ticks: ReadonlyArray<Tick>,
): Counted => {
  const { key, where, font, face, size, align, fill } = look;
  const width = (text: string): number => font.measure(text, size);

  const laid = (text: string) =>
    layoutRuns(font, [{ text, face: font, style: undefined }], where, { size });

  const probe = laid("0");
  const [probeLine] = probe.lines;
  if (!probeLine) {
    throw new SceneError(`count() in ${where} could not lay out a digit.`);
  }
  const top = probeLine.at[1];
  const height = probe.box.height;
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

  const [lead, tail] = [width(before), width(after)];
  const full = lead + sum(widths) + tail;
  const right = full - tail;
  const share = { start: 0, center: 0.5, end: 1 }[align];

  const lefts = widths.map((_, j) => right - sum(widths.slice(0, j + 1)));
  const numberWidth = (text: string): number => sum(widths.slice(0, characters(text).length));

  const shift = (text: string): number => -(full - (lead + numberWidth(text) + tail)) * (1 - share);
  const box: Box = { x: 0, y: 0, width: full, height };
  const paint = fill(box);

  const node = (
    part: string,
    lines: ReadonlyArray<TextLine>,
    at: Animated<Vec>,
    own: Box,
  ): TextNode => ({
    kind: "text",
    key: `${key}/${part}`,
    box: own,
    at,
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

    const at = placed(ticks, (text) => {
      const char = characters(text)[j];

      return [0, -(char === undefined ? chars.length : chars.indexOf(char)) * step];
    });

    return [
      node(String(j), lines, at, {
        x: left,
        y: 0,
        width: columnWidth,
        height: (chars.length - 1) * step + height,
      }),
    ];
  });

  const words = [
    ...(before.trim()
      ? [
          node(
            "before",
            linesOf(before, 0, 0),
            placed(ticks, (text) => [right - numberWidth(text) - lead + shift(text), 0]),
            { x: 0, y: 0, width: lead, height },
          ),
        ]
      : []),
    ...(after.trim()
      ? [
          node(
            "after",
            linesOf(after, 0, right),
            placed(ticks, (text) => [shift(text), 0]),
            { x: right, y: 0, width: tail, height },
          ),
        ]
      : []),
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
    box,
    baseline: top,
    node: {
      kind: "group",
      key: `${key}/digits`,
      box,
      at: [0, 0],
      origin: [0, 0],
      layers: [],
      effects: [],
      clip,
      children: [
        {
          kind: "group",
          key: `${key}/number`,
          box,
          at: placed(ticks, (text) => [shift(text), 0]),
          origin: [0, 0],
          layers: [],
          effects: [],
          children: digits.reverse(),
        },
        ...words,
      ],
    },
  };
};
