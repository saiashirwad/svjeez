import { SceneError } from "../model/scene-error";
import { valueAt } from "../model/sample";
import { ease } from "../model/time";
import type { Seconds } from "../model/time";
import type { Animated, Box, Geometry, Key, Layer, SceneNode, TextRun, Vec } from "../model/ir";
import type { Mix } from "../model/steps";
import type { Span } from "./span";
import type { Anim } from "./track";
import type { TextChild } from "./nodes";
import { changesOf } from "./count";
import type { Tick } from "./count";
import { joined, metricsOf, paintsIn, placed, runsOf, widthOf } from "./live";
import type { Piece, RunLook } from "./live";

/**
 * How typed() cuts text into what it shows one at a time: the units, in order, which join back into the text.
 * `"chars"` and `"words"` are built in; any function that keeps that promise works too.
 */
export type Split = (text: string) => ReadonlyArray<string>;

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** One character at a time: a grapheme, so an emoji with its skin tone or a letter with its accent is one keystroke. */
const chars: Split = (text) => Array.from(graphemes.segment(text), (part) => part.segment);

/** One word at a time, with the spaces after it. */
const words: Split = (text) => text.match(/\s+|\S+\s*/g) ?? [];

export interface Caret {
  /** Blink while nothing is typed, as a text field's caret does. Default true. */
  readonly blink?: boolean;
  /** How visible the caret is, on top of its blinking: a track turns it on and off with focus. */
  readonly opacity?: Anim<number>;
}

export interface TypedOptions {
  /** What it types one at a time. Default `"chars"`. */
  readonly by?: "chars" | "words" | Split;
  /** A caret after the last thing shown. Default false. */
  readonly caret?: boolean | Caret;
}

const isTiming = (value: Span | TypedOptions | undefined): value is Span =>
  value !== undefined && "start" in value;

export interface Typed {
  readonly kind: "typed";
  /** A string track, or the words to type (strings and runs) over `timing`. */
  readonly content: Anim<string> | TextChild;
  readonly timing: Span | undefined;
  readonly by: Split;
  readonly caret: Caret | undefined;
}

/**
 * Text that is typed out a unit at a time, anywhere inside a `text()` or `run()`, next to strings, runs and other
 * typed()s or count()s: what follows it moves as it types.
 *
 * Give it words and the span (or timeline stage) they are typed over; the words may hold `run()`s, which keep their style:
 *
 *     text({ font: "mono", size: 14, fill: ink }, [run({ fill: green }, "$ "), typed("ship deploy --prod", t.type)]);
 *     text({ font: "mono", size: 14 }, typed([run({ fill: green }, "$ "), "ship deploy"], t.type, { caret: true }));
 *
 * Or give it a string track: each `.to(next, span(…))` erases back to what the two strings share, then types the rest,
 * a unit at a time (`by`: `"chars"`, `"words"` or a split of your own), the span's curve pacing them. A string track's
 * steps are linear unless given a curve.
 *
 *     const title = track("").to("Save drafts", span(0.2, 1)).to("Save offline", span(2, 0.8));
 *     text({ size: 14, fill: ink }, typed(title, { by: "words", caret: true }));
 */
export function typed(
  content: Anim<string> | TextChild,
  ...rest: [timing: Span, options?: TypedOptions] | [options?: TypedOptions]
): Typed {
  const [first, second] = rest;
  const timing = isTiming(first) ? first : undefined;
  const { by = "chars", caret } = (isTiming(first) ? second : first) ?? {};
  const split = by === "chars" ? chars : by === "words" ? words : by;

  if (typeof split !== "function") {
    throw new SceneError(
      `typed() takes "chars", "words", or a split for by, as in { by: "words" }, got ${JSON.stringify(by)}.`,
      'Use "chars", "words", or a function from a string to the units it is typed in.',
    );
  }

  return {
    kind: "typed",
    content,
    timing,
    by: split,
    caret: caret === true ? {} : caret === false || caret === undefined ? undefined : caret,
  };
}

export const isTyped = (value: unknown): value is Typed =>
  typeof value === "object" && value !== null && "kind" in value && value.kind === "typed";

/** Where each unit of `text` ends, in UTF-16 code units, after checking the units are the text. */
const endsOf = (text: string, by: Split, where: string): Array<number> => {
  const units = by(text);

  if (units.join("") !== text || units.some((unit) => unit === "")) {
    throw new SceneError(
      `${where} types ${JSON.stringify(text)} by a split that cuts it into ${JSON.stringify(units)}, which isn't the text in pieces.`,
      "A split returns the units of the text in order, none empty, so they join back into it.",
    );
  }
  let end = 0;

  return units.map((unit) => (end += unit.length));
};

/** How much of `a` and `b` is the same, in whole characters, as a length into both. */
const sharedOf = (a: string, b: string): number => {
  const [left, right] = [chars(a), chars(b)];
  let length = 0;

  for (const [i, unit] of left.entries()) {
    if (unit !== right[i]) {
      break;
    }
    length += unit.length;
  }

  return length;
};

/**
 * What an edit from `from` to `to` shows after each keystroke: `from` erased a unit at a time back to what the two share,
 * then `to` typed out from there. The last one is `to`.
 */
export const editOf = (from: string, to: string, by: Split, where = "typed()"): Array<string> => {
  const shared = sharedOf(from, to);

  const erased = endsOf(from, by, where)
    .filter((end) => end > shared && end < from.length)
    .reverse()
    .map((end) => from.slice(0, end));

  const typedOut = endsOf(to, by, where)
    .filter((end) => end > shared)
    .map((end) => to.slice(0, end));

  return [...erased, ...(shared < from.length ? [from.slice(0, shared)] : []), ...typedOut];
};

/** The text partway through an edit, `amount` of its keystrokes in, so a track of strings can be read at any time. */
export const typing = (by: Split): Mix<string> => {
  const edits = new Map<string, Array<string>>();

  return (from, to, amount, where) => {
    if (from === to || !(amount > 0)) {
      return from;
    }
    const id = `${from}\0${to}`;
    const steps = edits.get(id) ?? editOf(from, to, by, where);

    edits.set(id, steps);
    const done = Math.floor(Math.min(1, amount) * steps.length + 1e-9);

    return done === 0 ? from : (steps[done - 1] ?? to);
  };
};

/** Every change of the typed text over the scene, from the lane its track lowered to. */
export const typedTicks = (
  value: Animated<string>,
  by: Split,
  duration: Seconds,
  where: string,
): Array<Tick> => {
  const mix = typing(by);

  const show = (t: Seconds): string =>
    valueAt(value, t, (a, b, amount) => mix(a, b, amount, where));

  const ticks = changesOf(show, duration, 1 / 1000);

  for (const { text } of ticks) {
    if (/[\r\n]/.test(text)) {
      throw new SceneError(
        `${where} types ${JSON.stringify(text)}, and typed text is one line.`,
        "Give each line a text() of its own.",
      );
    }
  }

  return ticks;
};

/** Half a blink: the caret is on this long, then off this long, while nothing is typed. */
const BLINK = 0.5;

export const still = (opacity: Animated<number>): Layer => ({
  offset: [0, 0],
  rotate: 0,
  scale: [1, 1],
  skew: 0,
  opacity,
});

/** Keys that hold each value from its time until the next, dropping repeats. */
export const stepped = (values: ReadonlyArray<{ t: Seconds; value: number }>): Animated<number> => {
  const keys: Array<Key<number>> = [];

  for (const { t, value } of values) {
    const last = keys.at(-1);

    if (last?.value === value) {
      continue;
    }
    keys.push(last ? { t, value, ease: ease.hold } : { t, value });
  }

  const [first, second, ...rest] = keys;

  if (!first) {
    throw new SceneError("A stepped animation needs at least one value.");
  }
  return second ? { kind: "lane", keys: [first, second, ...rest] } : first.value;
};

/** A clip that steps to each right edge at its time, held between them. */
const steppedClip = (
  rights: ReadonlyArray<{ t: Seconds; right: number }>,
  window: (right: number) => Geometry,
): Animated<Geometry> => {
  const keys: Array<Key<Geometry>> = [];
  let last: number | undefined;

  for (const { t, right } of rights) {
    if (right === last) {
      continue;
    }
    keys.push(
      last === undefined
        ? { t, value: window(right) }
        : { t, value: window(right), ease: ease.hold },
    );
    last = right;
  }

  const [first, second, ...rest] = keys;

  if (!first) {
    throw new SceneError("A stepped clip needs at least one right edge.");
  }
  return second ? { kind: "lane", keys: [first, second, ...rest] } : first.value;
};

/** On while typing, and blinking off and on from half a blink after each keystroke until the next. */
const blinking = (ticks: ReadonlyArray<Tick>, duration: Seconds): Animated<number> => {
  const values: Array<{ t: Seconds; value: number }> = [];

  ticks.forEach(({ t }, i) => {
    const until = ticks[i + 1]?.t ?? duration;

    values.push({ t, value: 1 });

    for (let k = 1; t + k * BLINK < until - 1e-6; k++) {
      values.push({ t: Math.round((t + k * BLINK) * 1e4) / 1e4, value: k % 2 === 1 ? 0 : 1 });
    }
  });

  return stepped(values);
};

/**
 * The longest texts the ticks show, and which of them each tick shows the start of. A tick keeps the text the one before
 * it showed while it can, else takes the one it is typing toward, so an edit switches texts where the two read the same.
 */
interface Branches {
  /** The longest texts shown, none the start of another. */
  readonly texts: ReadonlyArray<string>;
  /** For each tick, the index of the text it shows the start of. */
  readonly shows: ReadonlyArray<number>;
}

const branchesOf = (ticks: ReadonlyArray<Tick>): Branches => {
  const all = [...new Set(ticks.map((tick) => tick.text))];

  const texts = all.filter(
    (text) => !all.some((other) => other !== text && other.startsWith(text)),
  );

  const shows: Array<number> = [];

  ticks.forEach(({ text }, i) => {
    const fits = texts.flatMap((full, b) => (full.startsWith(text) ? [b] : []));
    const last = shows.at(-1);

    if (last !== undefined && fits.includes(last)) {
      shows.push(last);

      return;
    }

    const reached = (b: number): number => {
      const at = ticks.findIndex((tick, j) => j >= i && tick.text === texts[b]);

      return at < 0 ? Infinity : at;
    };

    shows.push(fits.reduce((best, b) => (reached(b) < reached(best) ? b : best)));
  });

  return { texts, shows };
};

/** How a typed text is cut into styles: each part styles the text up to its `end` (a length in UTF-16 code units). */
export interface Part {
  readonly end: number;
  readonly look: RunLook;
  readonly spacing: number;
}

/** `text`, which is the start of what is typed, as the pieces the parts style. */
export const slicedBy = (text: string, parts: ReadonlyArray<Part>): Array<Piece> => {
  let from = 0;

  return parts.flatMap(({ end, look, spacing }) => {
    const to = Math.min(end, text.length);
    const words = text.slice(from, to);

    from = Math.max(from, to);

    return words === "" ? [] : [{ text: words, look, spacing }];
  });
};

export interface TypedLook {
  readonly key: string;
  readonly where: string;
  readonly size: number;
  /** What is drawn before the typed text, in step with it: the words that come right before a typed(). */
  readonly lead: ReadonlyArray<Piece>;
  readonly parts: ReadonlyArray<Part>;
  readonly caret: Caret | undefined;
  /** The caret's own opacity, lowered, when it has one. */
  readonly caretOpacity?: Animated<number>;
}

/** What a live text needs of one of its parts: how wide it is at each tick, and how to draw it where the line puts it. */
export interface Built {
  readonly top: number;
  readonly height: number;
  /** Extra room to the right that the part's mark takes, such as a caret. */
  readonly spare: number;
  readonly ticks: ReadonlyArray<Tick> | undefined;
  readonly width: (text: string) => number;
  /** What the part shows when its text is `text`, caret aside. */
  readonly shown: (text: string) => string;
  readonly node: (at: Animated<Vec>) => SceneNode;
}

/**
 * A typing part of a text as nodes: each longest text it shows is drawn once, whole, and clipped to as much of it as is
 * typed, the clip stepping from keystroke to keystroke. Texts that share a start draw it in the same place, so an edit
 * that erases back to it and types something else switches from one to the other without a glyph moving. A caret, when
 * asked for, steps to the end of the text.
 */
export const typedSegment = (
  look: TypedLook,
  ticks: ReadonlyArray<Tick>,
  duration: Seconds,
): Built => {
  const { key, where, size, lead, parts, caret } = look;
  const { top, height } = metricsOf(
    [...lead, ...parts].map((each) => each.look),
    size,
    where,
  );
  const widths = new Map<string, number>();
  const piecesOf = (text: string): Array<Piece> => [...lead, ...slicedBy(text, parts)];

  const width = (text: string): number => {
    const known = widths.get(text);

    if (known !== undefined) {
      return known;
    }
    const measured = widthOf(piecesOf(text), size, where);

    widths.set(text, measured);

    return measured;
  };

  const thick = Math.max(1, Math.round(size * 0.08 * 100) / 100);
  const reach = Math.max(width(""), ...ticks.map(({ text }) => width(text)));
  const { texts, shows } = branchesOf(ticks);
  const down = size / 2;
  const estimated = [...lead, ...parts].some((each) => each.look.font.estimated);

  const window = (right: number): Geometry => ({
    kind: "points",
    points: [
      [0, -down],
      [right, -down],
      [right, height + down],
      [0, height + down],
    ],
    closed: true,
  });

  const node = (at: Animated<Vec>): SceneNode => {
    const box: Box = { x: 0, y: 0, width: reach + (caret ? thick : 0), height };
    const paint = paintsIn(box);

    // A system font's widths are estimates, so a clip cut at an estimated edge can slice the last characters off in a
    // viewer whose font is wider. Instead draw each text it shows once, a tspan per keystroke with no x of its own, so the
    // viewer lays the line out with its own font. Each tspan is hidden until its keystroke: hidden text keeps its room,
    // so nothing moves, and nothing is clipped, whatever the font measures.
    const words = estimated
      ? texts.map((text, b): SceneNode => {
          const ends = [
            ...new Set(
              ticks.flatMap((tick) =>
                tick.text !== "" && text.startsWith(tick.text) ? [tick.text.length] : [],
              ),
            ),
          ].sort((a, c) => a - c);

          const runs: Array<TextRun> = [];
          let x = 0;

          /** The run(s) of `pieces` after those so far, shown while the tick's text reaches `end` on this branch. */
          const add = (pieces: ReadonlyArray<Piece>, end: number): void => {
            const shown = stepped(
              ticks.map((tick, i) => ({
                t: tick.t,
                value: shows[i] === b && tick.text.length >= end ? 1 : 0,
              })),
            );

            for (const run of runsOf(pieces, [x, top], size, where, paint)) {
              runs.push({
                ...run,
                ...(runs.length > 0 && { flow: true }),
                ...(shown !== 1 && { shown }),
              });
              x += run.advances.reduce((a, c) => a + c, 0);
            }
          };

          add(lead, 0);
          let from = 0;

          for (const to of ends) {
            let begin = 0;

            add(
              parts.flatMap(({ end: partEnd, look: partLook, spacing }): Array<Piece> => {
                const lo = Math.max(from, begin);
                const hi = Math.min(to, partEnd);

                begin = partEnd;

                return hi > lo ? [{ text: text.slice(lo, hi), look: partLook, spacing }] : [];
              }),
              to,
            );
            from = to;
          }

          return {
            kind: "text",
            key: texts.length === 1 ? `${key}/words` : `${key}/words${b + 1}`,
            box,
            at: [0, 0],
            origin: [0, 0],
            layers: [],
            effects: [],
            size,
            lines: [{ at: [0, top], runs }],
          };
        })
      : texts.map((text, b): SceneNode => {
          const rights = ticks.map(({ t, text: shown }, i) => ({
            t,
            right: shows[i] === b ? Math.round(width(shown) * 1000) / 1000 : 0,
          }));

          return {
            kind: "text",
            key: texts.length === 1 ? `${key}/words` : `${key}/words${b + 1}`,
            box,
            at: [0, 0],
            origin: [0, 0],
            layers: [],
            effects: [],
            clip: steppedClip(rights, window),
            size,
            lines: [{ at: [0, top], runs: runsOf(piecesOf(text), [0, top], size, where, paint) }],
          };
        });

    const last = parts.at(-1);

    const cursor: Array<SceneNode> =
      caret && last
        ? [
            {
              kind: "shape",
              key: `${key}/caret`,
              box: { x: 0, y: 0, width: thick, height },
              at: placed(ticks, ({ text }) => [width(text), 0]),
              origin: [0, 0],
              layers: [
                ...(caret.blink === false ? [] : [still(blinking(ticks, duration))]),
                ...(look.caretOpacity === undefined ? [] : [still(look.caretOpacity)]),
              ],
              effects: [],
              geometry: {
                kind: "points",
                points: [
                  [0, 0],
                  [thick, 0],
                  [thick, height],
                  [0, height],
                ],
                closed: true,
              },
              fill: paint(last.look),
            },
          ]
        : [];

    return {
      kind: "group",
      key: `${key}/typed`,
      box,
      at,
      origin: [0, 0],
      layers: [],
      effects: [],
      children: [...words, ...cursor],
    };
  };

  return {
    top,
    height,
    spare: caret ? thick : 0,
    ticks,
    width,
    shown: (text) =>
      joined(piecesOf(text))
        .map((piece) => piece.text)
        .join(""),
    node,
  };
};
