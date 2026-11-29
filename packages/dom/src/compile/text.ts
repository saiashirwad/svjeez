import { blur, font, rect, run as runOf, shadow, shape, text as textOf } from "svjeez";
import type { Anim, SceneElement, Effect, Font } from "svjeez";

import type { Run as Captured, TextNode } from "../schema.ts";
import { painted } from "./context.ts";
import type { Context, Solid } from "./context.ts";
import { add, sub } from "./geometry.ts";
import type { Vec } from "./geometry.ts";
import { bytesOf } from "./image.ts";

/** The embedded web font that is `family` at this weight and slant, or the closest weight of it. */
const embedded = (ctx: Context, family: string, weight: number, italic: boolean) =>
  ctx.faces
    .filter(
      (one) =>
        one.family.toLowerCase() === family.toLowerCase() &&
        one.italic === italic &&
        one.src.startsWith("data:"),
    )
    .sort((a, b) => Math.abs(a.weight - weight) - Math.abs(b.weight - weight))[0];

/** `"Helvetica Neue", Arial, sans-serif` as the page's embedded font of that name, or else a system font. */
export const face = (ctx: Context, { family, weight, italic }: Captured["font"]): Font => {
  const id = `${family}\0${weight}\0${italic}`;
  const known = ctx.fonts.get(id);

  if (known) {
    return known;
  }

  const [first = "sans-serif", ...fallback] = family
    .split(",")
    .map((name) => name.trim().replaceAll(/^["']|["']$/g, ""))
    .filter(Boolean);

  const web = embedded(ctx, first, weight, italic);
  const bytes = web && bytesOf(web.src);
  let made: Font | undefined;

  if (bytes) {
    try {
      made = font(bytes, { family: first, weight, italic });
    } catch (error) {
      ctx.note(
        first,
        `the web font ${first} could not be read, so it is a system font (${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }

  made ??= font.system(first, { weight, italic, ...(fallback.length > 0 && { fallback }) });

  ctx.fonts.set(id, made);

  return made;
};

/** Where a decoration's line starts below the baseline, in em, and how it is anchored: by its top. */
const LINES = {
  underline: (size: number) => size * 0.1,
  overline: (size: number) => -size * 0.9,
  "line-through": (size: number, thickness: number) => -size * 0.3 - thickness / 2,
} as const;

const run = (
  one: Captured,
  at: Vec,
  key: string,
  ctx: Context,
  opacity?: Anim<number>,
): Array<SceneElement> => {
  const fill = painted(one.color);

  const [words, advances] = one.rtl
    ? [`\u2067${one.text}\u2069`, [0, ...one.advances, 0]]
    : [one.text, one.advances];

  const width = advances.reduce((sum, advance) => sum + advance, 0);
  const out: Array<SceneElement> = [];

  if (fill && one.text !== "") {
    const glyphs = (key: string, color: Solid, where: Vec, effects?: Array<Effect>) =>
      textOf(
        {
          key,
          font: face(ctx, one.font),
          size: one.font.size,
          fill: color,
          ...(one.letterSpacing !== 0 && { letterSpacing: one.letterSpacing }),
          ...(effects && { effects }),
          ...(opacity !== undefined && { opacity }),
          at: where,
          anchor: "baseline-left",
        },
        runOf({ advances }, words),
      );

    const shadows = (one.shadows ?? []).flatMap((s) => {
      const paint = painted(s.color);

      const offset: Vec = [s.x, s.y];

      return paint ? [{ paint, offset, sigma: s.blur / 2 }] : [];
    });

    const [only, ...more] = shadows;

    if (only && more.length === 0) {
      out.push(
        glyphs(key, fill.rgba, at, [
          shadow({
            color: only.paint.hex,
            offset: only.offset,
            blur: only.sigma,
            opacity: only.paint.alpha,
          }),
        ]),
      );
    } else {
      [...shadows]
        .reverse()
        .forEach(({ paint, offset, sigma }, i) =>
          out.push(
            glyphs(
              `${key}-shadow${shadows.length - i}`,
              paint.rgba,
              add(at, offset),
              sigma > 0 ? [blur(sigma)] : undefined,
            ),
          ),
        );

      out.push(glyphs(key, fill.rgba, at));
    }
  }

  const line = one.decoration && painted(one.decoration.color);

  if (one.decoration && line) {
    for (const name of one.decoration.lines) {
      out.push(
        shape({
          key: `${key}-${name}`,
          geometry: rect(width, one.decoration.thickness),
          at: [at[0], at[1] + LINES[name](one.font.size, one.decoration.thickness)],
          fill: line.rgba,
        }),
      );
    }
  }

  return out;
};

/**
 * A text node's line fragments, positioned by their baseline in the parent's frame `origin`. A node typed from state to
 * state (see `typings`) is its typed text instead, starting where its text (or its placeholder) does, with the placeholder
 * drawn as usual under the opacity that hides it while there is text.
 */
export const text = (
  node: TextNode,
  origin: Vec,
  key: string,
  path: string,
  ctx: Context,
): Array<SceneElement> => {
  const typing = ctx.typings.get(path);

  if (!typing) {
    return node.runs.flatMap((one, i) => run(one, sub([one.x, one.y], origin), `${key}.${i}`, ctx));
  }

  const { look } = typing;
  const [first] = node.runs;
  const fill = painted(look.color);

  return [
    ...(node.placeholder
      ? node.runs.flatMap((one, i) =>
          run(one, sub([one.x, one.y], origin), `${key}.${i}`, ctx, typing.hint),
        )
      : []),
    ...(first && fill
      ? [
          textOf(
            {
              key: `${key}.typed`,
              font: face(ctx, look.font),
              size: look.font.size,
              fill: fill.rgba,
              ...(look.letterSpacing !== 0 && { letterSpacing: look.letterSpacing }),
              at: sub([first.x, first.y], origin),
              anchor: "baseline-left",
            },
            typing.text,
          ),
        ]
      : []),
  ];
};
