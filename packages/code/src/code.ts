import { component, ease, group, rect, run, text, track } from "svjeez";
import type { Common, FontValue, Span } from "svjeez";

import { SceneError } from "svjeez/render";
import { highlight } from "./highlight.ts";
import type { Lang, Piece } from "./highlight.ts";
import { checkStyle, faceOf } from "./layout.ts";
import type { Palette } from "./roles.ts";
import { lines } from "./split.ts";
import type { CodePart, Split } from "./split.ts";

/** What `part` may set on one part's text: how it is drawn, not where it sits or what it is called. */
export type PartStyle = Pick<
  Common,
  "opacity" | "scale" | "rotate" | "skew" | "origin" | "effects" | "blend"
>;

export interface CodeProps extends Common {
  readonly lang: Lang;
  readonly font: FontValue;
  readonly size: number;
  readonly palette: Palette;
  readonly lineHeight?: number;
  readonly tabSize?: number;
  /** How the code is cut into nodes and keyed: `lines` (the default), `codeTokens`, `codeTokens.across(a, b)` or your own split. */
  readonly by?: Split;
  /** Names the lines instead of `line-1`, `line-2`…, one per line, empty ones included. Only with `by: lines`. */
  readonly keys?: ReadonlyArray<string>;
  /**
   * Styles one part of the code, the line or token `by` cut out: its result is spread onto that part's `text()`, and may be animated.
   * Dim all but a few tokens with `part: (p) => focus.has(p.key) ? {} : { opacity: 0.3 }`; it follows a part's key through a morph.
   */
  readonly part?: (part: CodePart) => PartStyle;
  readonly typing?: Span;
  /** The code, as one string. */
  readonly source: string;
}

const lengthOf = (pieces: ReadonlyArray<Piece>): number =>
  Array.from(
    pieces
      .map(([, text]) => text)
      .join("")
      .trimEnd(),
  ).length;

const isSource = (value: string | ReadonlyArray<string>): value is string =>
  typeof value === "string";

/**
 * Draws highlighted `source`: one `text()` per line (or token, per `by`), set at its measured column.
 * Takes `at`, `key`, `ref` and the node's other common props; `typing` reveals the code character by character.
 */
export const code = component<CodeProps>({
  name: "code",
  render: ({
    lang,
    font,
    size,
    palette,
    lineHeight = 1.5,
    tabSize,
    by = lines,
    keys,
    part,
    typing,
    source,
    ...common
  }) => {
    if (!isSource(source)) {
      throw new SceneError(
        "code() needs source that is one string of source code.",
        "Write the code as one string: code({ source: `const x = 1;`, ... }).",
      );
    }

    checkStyle({ size, lineHeight }, "code()");

    const highlighted = highlight(source, lang, { tabSize });

    if (keys && by !== lines) {
      throw new SceneError(
        "keys names lines, but this code() is split another way.",
        "Leave out keys, or split by: lines.",
      );
    }

    if (keys && keys.length !== highlighted.length) {
      throw new SceneError(
        `keys names ${keys.length} lines, but the code has ${highlighted.length}.`,
        "Give one key per line, empty lines included.",
      );
    }

    const face = faceOf(font);
    const parts = by(highlighted).map((part) => ({ ...part, chars: lengthOf(part.pieces) }));
    const total = parts.reduce((sum, { chars }) => sum + chars, 0);
    let typed = 0;

    return group(
      common,
      parts.map((own) => {
        const { key, line, col, pieces, chars } = own;

        if (chars === 0) {
          return null;
        }

        const when = typing && {
          start: typing.start + (typing.duration * typed) / total,
          duration: (typing.duration * chars) / total,
        };

        const before = (highlighted[line - 1] ?? [])
          .map(([, piece]) => piece)
          .join("")
          .slice(0, col);

        typed += chars;

        return text(
          {
            key: keys?.[line - 1] ?? key,
            ...part?.(own),
            font,
            size,
            fill: palette.plain,
            at: [col === 0 ? 0 : face.measure(before, size), (line - 1) * lineHeight * size],
            anchor: "top-left",
            clip:
              when &&
              ((box) =>
                track(rect(0, box.height)).to(rect(box.width, box.height), when, {
                  curve: ease.steps(chars),
                })),
          },
          pieces.map(([role, piece]) => run({ fill: palette[role] }, piece)),
        );
      }),
    );
  },
});
