import { SceneError } from "../model/scene-error";
import { Font, FontFamily, isFontValue, systemFonts } from "../font/font";
import type { FontValue } from "../font/font";
import type { Face } from "../model/ir";
import type { LoweredRunProps, RunProps, RunStyle, SceneElement, TextChild } from "./nodes";
import { isCount, isElement, isWords } from "./count";
import type { Count, TextContent } from "./count";
import { isDerived } from "./derived";
import type { Derived } from "./derived";
import { isTrack } from "./track";
import type { Anim, Track } from "./track";
import { isTyped } from "./typed";
import type { Typed } from "./typed";
import { isArray, isObject } from "../model/guards";

export type Asked = RunStyle & Required<Pick<RunStyle, "font">>;

/** The fonts a scene defines, by role. */
export type FontRoles = Readonly<Record<string, FontValue>>;

/** The roles of `scene({ fonts })`: the system stacks for `"system"` or nothing, else the fonts as given. */
export const rolesOf = (fonts: "system" | FontRoles | undefined): FontRoles => {
  if (fonts === undefined || fonts === "system") {
    return systemFonts;
  }

  if (!isObject(fonts) || isFontValue(fonts)) {
    throw new SceneError(
      `scene() needs fonts as "system" or an object of roles, got ${String(fonts)}.`,
      'Write fonts: { sans: await google("Inter"), mono: await google("JetBrains Mono") }, or fonts: "system".',
    );
  }

  for (const [role, value] of Object.entries(fonts)) {
    if (!isFontValue(value)) {
      throw new SceneError(
        `scene() has fonts.${role} that is not a font: got ${String(value)}.`,
        'Give a font made by font(), font.load(), font.family() or @svjeez/fonts, and await google(...) before passing it, as in fonts: { sans: await google("Inter") }.',
      );
    }
  }

  return fonts;
};

/** The font a `text()` or `run()` means: a font value as given, or the scene's font for a role name. */
export const fontOfRole = (roles: FontRoles, ref: FontValue | string, where: string): FontValue => {
  if (typeof ref !== "string") {
    return ref;
  }
  const found = Object.hasOwn(roles, ref) ? roles[ref] : undefined;

  if (found) {
    return found;
  }
  const defined = Object.keys(roles);

  throw new SceneError(
    `${where} uses the font role "${ref}", but scene({ fonts }) defines only ${defined.length === 0 ? "no roles" : defined.join(", ")}.`,
    `Add ${ref} to scene({ fonts: { ${ref}: await google("Inter") } }), pass a font value as font, or use fonts: "system" for the sans, serif and mono system stacks.`,
  );
};

export interface AskedPiece {
  readonly text: string;
  readonly asked: Asked;
  readonly advances?: ReadonlyArray<number>;
}

/** A count() in the text, in the style around it. */
export interface AskedCount {
  readonly count: Count;
  readonly asked: Asked;
}

/** A typed() in the text: the track it types, or else the pieces it types over its timing, in the style around it. */
export interface AskedTyped {
  readonly typed: Typed;
  readonly asked: Asked;
  /** What it types when it has its own timing: a string track, or a plain string that is already typed. */
  readonly source: string | Track<string> | Derived<string> | undefined;
  readonly pieces: ReadonlyArray<AskedPiece>;
}

const isSource = (value: Anim<string> | TextChild): value is Track<string> | Derived<string> =>
  isObject(value) && (isTrack<unknown>(value) || isDerived<unknown>(value));

const isRun = (
  child: SceneElement,
): child is { readonly type: "run"; readonly props: LoweredRunProps } => child.type === "run";

const over = (style: Asked, run: RunProps): Asked => ({
  ...style,
  ...(run.font !== undefined && { font: run.font }),
  ...(run.weight !== undefined && { weight: run.weight }),
  ...(run.italic !== undefined && { italic: run.italic }),
  ...(run.fill !== undefined && { fill: run.fill }),
  ...(run.opacity !== undefined && { opacity: run.opacity }),
  ...(run.letterSpacing !== undefined && { letterSpacing: run.letterSpacing }),
});

const wordsOf = (child: TextContent): string | undefined => {
  if (isWords(child)) {
    return String(child);
  }

  return isArray(child) && child.every(isWords) ? child.join("") : undefined;
};

const measured = (run: LoweredRunProps, style: Asked, where: string): Array<AskedPiece> => {
  const words = wordsOf(run.children);
  const { advances = [] } = run;

  if (words === undefined) {
    throw new SceneError(
      `${where} has a run() with advances that holds more than plain text.`,
      "A run with advances is one string: put its advances on the run() around those words, and nest nothing in it.",
    );
  }

  if (/[\r\n]/.test(words)) {
    throw new SceneError(
      `${where} has a run() with advances that holds a line break.`,
      "A run with advances is one line: use one run() per line.",
    );
  }

  // Font advances are indexed by Unicode code point, rather than grapheme cluster.
  const characters = Array.from(words).length;
  if (advances.length !== characters || !advances.every((each) => Number.isFinite(each))) {
    throw new SceneError(
      `${where} has a run() of ${characters} characters (${JSON.stringify(words)}) but ${advances.length} advances.`,
      "Give advances one finite number per character, in scene units.",
    );
  }

  return [{ text: words, asked: over(style, run), advances }];
};

/** What a text() holds, in order: strings and runs as styled pieces, count()s and typed()s each in the style around them. */
export const piecesOf = (
  children: TextContent,
  style: Asked,
  where: string,
): Array<AskedPiece | AskedCount | AskedTyped> => {
  if (children === undefined || children === null || children === false) {
    return [];
  }

  if (isCount(children)) {
    return [{ count: children, asked: style }];
  }

  if (isTyped(children)) {
    const { content } = children;

    if (isSource(content) || (typeof content === "string" && children.timing === undefined)) {
      return [{ typed: children, asked: style, source: content, pieces: [] }];
    }
    const pieces = piecesOf(content, style, where);

    if (!pieces.every((piece) => "text" in piece && piece.advances === undefined)) {
      throw new SceneError(
        `${where} types something other than plain words and run()s: a count(), another typed() or a run() with advances.`,
        "typed() types strings and run()s; give a count() or a second typed() its own place in the text().",
      );
    }

    return [
      {
        typed: children,
        asked: style,
        source: undefined,
        pieces: pieces.filter((piece) => "text" in piece),
      },
    ];
  }

  if (isWords(children)) {
    return [{ text: String(children), asked: style }];
  }

  if (isArray(children)) {
    return children.flatMap((child) => piecesOf(child, style, where));
  }

  if (isElement(children) && isRun(children) && children.props.advances !== undefined) {
    return measured(children.props, style, where);
  }

  if (isElement(children) && isRun(children)) {
    return piecesOf(children.props.children, over(style, children.props), where);
  }

  throw new SceneError(
    `${where} holds ${isElement(children) ? `a ${children.type}()` : String(children)}. A text() holds strings and run()s; put other nodes beside it, in a group() or a stack().`,
  );
};

// oxlint-disable-next-line @nkzw/no-instanceof -- Font owns private font data; structural lookalikes are not font instances.
const nameOf = (value: FontValue): string => (value instanceof Font ? value.family : value.name);

const faceName = (family: string, weight: number, italic: boolean): string =>
  `${family} ${weight}${italic ? " italic" : ""}`;

export const faceOf = (
  value: FontValue | undefined,
  weight: number | undefined,
  italic: boolean | undefined,
  where: string,
): Font => {
  // oxlint-disable-next-line @nkzw/no-instanceof -- Both classes own private data and must be constructed by the font API.
  if (!(value instanceof Font) && !(value instanceof FontFamily)) {
    throw new SceneError(
      `${where} takes a font role of the scene or a font made by font(), font.load(), font.family() or @svjeez/fonts, got ${String(value)}.`,
      'Pass a role such as "sans" or "mono", or a font value; await google(...) before passing it.',
    );
  }

  if (weight !== undefined && !(weight >= 1 && weight <= 1000)) {
    throw new SceneError(`${where} needs a weight between 1 and 1000, got ${weight}.`);
  }

  // oxlint-disable-next-line @nkzw/no-instanceof -- Distinguish an individual font instance from its family.
  if (value instanceof Font) {
    const slanted = italic ?? value.italic;

    if ((weight ?? value.weight) === value.weight && slanted === value.italic) {
      return value;
    }

    if (value.format === "system") {
      return value.restyled(weight ?? value.weight, slanted);
    }

    throw new SceneError(
      `${where} asks for ${faceName(value.family, weight ?? value.weight, slanted)}, but its font is the one face ${faceName(value.family, value.weight, value.italic)}. Only ${faceName(value.family, value.weight, value.italic)} is loaded. To use ${faceName(value.family, weight ?? value.weight, slanted)}, load it as well: font={await google.family("${value.family}", [{ weight: ${value.weight}${value.italic ? ", italic: true" : ""} }, { weight: ${weight ?? value.weight}${slanted ? ", italic: true" : ""} }])}, or font.family(…) over your font files. Or ask for ${value.weight}${value.italic ? " italic" : ""}.`,
    );
  }

  const slanted = italic ?? false;

  if (weight !== undefined) {
    const found = value.faces.find((face) => face.weight === weight && face.italic === slanted);

    if (found) {
      return found;
    }

    const has = value.faces.map((face) => `${face.weight}${face.italic ? " italic" : ""}`);

    throw new SceneError(
      `${where} asks for ${faceName(value.name, weight, slanted)}, which its family doesn't have: it has ${has.join(", ")}. Load it into the family, e.g. google.family("${value.name}", [{ weight: ${weight}${slanted ? ", italic: true" : ""} }, …]) or font.family(…) with that face's file, or ask for one it has.`,
    );
  }

  const styled = value.faces.filter((face) => face.italic === slanted);

  if (styled.length === 0) {
    const has = value.faces.map((face) => `${face.weight}${face.italic ? " italic" : ""}`);

    throw new SceneError(
      `${where} asks for ${faceName(value.name, 400, slanted)}, which its family doesn't have: it has ${has.join(", ")}. Load it into the family, e.g. google.family("${value.name}", [{ weight: ${400}${slanted ? ", italic: true" : ""} }, …]) or font.family(…) with that face's file, or ask for one it has.`,
    );
  }

  const exact = styled.find((face) => face.weight === 400);

  if (exact) {
    return exact;
  }
  const heavier = styled.filter((face) => face.weight > 400).sort((a, b) => a.weight - b.weight);
  const lighter = styled.filter((face) => face.weight < 400).sort((a, b) => b.weight - a.weight);

  const closest = heavier.find((face) => face.weight <= 500) ?? lighter[0] ?? heavier[0];
  if (!closest) {
    throw new SceneError(`${where} has no face with a usable weight.`);
  }
  return closest;
};

interface Picked {
  readonly face: Face;
  readonly font: Font;
}

interface Family {
  readonly faces: Array<Font>;
}

export class FontBook {
  readonly #families = new Map<string, Family>();
  readonly #fallbacks = new Set<string>();

  /** Marks a family as drawing a character it lacks, so its CSS family list names the font's fallback stack. */
  fallBack(family: string): void {
    this.#fallbacks.add(family);
  }

  add(value: FontValue, face: Font): Picked {
    const family = nameOf(value);
    const known = this.#families.get(family) ?? { faces: [] };

    const same = known.faces.find(
      (each) => each.weight === face.weight && each.italic === face.italic,
    );

    if (same && same !== face && same.href !== face.href) {
      throw new SceneError(
        `Two different fonts are both ${faceName(family, face.weight, face.italic)}. Give one another family name with font(bytes, { family }).`,
      );
    }

    if (!same) {
      known.faces.push(face);
    } else if (same.subset && !face.subset) {
      known.faces[known.faces.indexOf(same)] = face;
    }
    this.#families.set(family, known);

    return {
      face: { family, weight: face.weight, italic: face.italic },
      font: same && !(same.subset && !face.subset) ? same : face,
    };
  }

  families(): Record<string, FontFamily> {
    return Object.fromEntries(
      [...this.#families].map(([name, { faces }]) => {
        const [first] = faces;
        return [
          name,
          new FontFamily(
            name,
            faces,
            first && (first.format === "system" || this.#fallbacks.has(name)) ? first.fallback : [],
          ),
        ];
      }),
    );
  }

  static missing(font: Font, text: string): Array<string> {
    // Glyph coverage is queried for each code point, including marks within a grapheme.
    return [
      ...new Set(Array.from(text).filter((char) => !drawsNothing(char) && !hasGlyph(font, char))),
    ];
  }
}

const drawsNothing = (char: string): boolean => /^[\s\p{Cc}\p{Cf}\u{FE00}-\u{FE0F}]$/u.test(char);

const hasGlyph = (font: Font, char: string): boolean => {
  try {
    return font.has(char);
  } catch {
    return true;
  }
};

export const charName = (char: string): string => {
  const point = char.codePointAt(0);
  if (point === undefined) {
    throw new SceneError("A character name needs a nonempty string.");
  }
  return `"${char}" (U+${point.toString(16).toUpperCase().padStart(4, "0")})`;
};
