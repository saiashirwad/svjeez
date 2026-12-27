import { SceneError } from "../model/scene-error";
import { contours, pathData } from "./glyf";
import { typesetter } from "./shape";
import type { Typesetter } from "./shape";
import { subsetWithReason } from "./subset";
import {
  isFixedPitch,
  isItalic,
  metrics,
  name,
  sfnt,
  SFNT_CFF,
  SFNT_TRUETYPE,
  weightOf,
} from "./sfnt";
import type { Metrics, Sfnt } from "./sfnt";
import { readSource } from "../author/source";
import { base64 } from "../model/base64";

type FontFormat = "ttf" | "otf" | "woff" | "woff2";

/** What a font file is, or `"system"` for a family the viewer already has. */
export type FontKind = FontFormat | "system";

/** How CSS spells a face's slant. */
export const cssFontStyle = (face: { readonly italic: boolean }): "normal" | "italic" =>
  face.italic ? "italic" : "normal";

export interface FontOptions {
  readonly family?: string;
  readonly weight?: number;
  readonly italic?: boolean;
  readonly fallback?: ReadonlyArray<string>;
  readonly subset?: boolean;
  readonly ligatures?: boolean;
  /** OpenType single-substitution features to activate (e.g. `["lnum"]`, `["tnum"]`, `["smcp"]`). */
  readonly features?: ReadonlyArray<string>;
  /** Vertical metrics as fractions of the size, for a font svjeez can't read. */
  readonly metrics?:
    | {
        readonly ascent: number;
        readonly descent: number;
        readonly lineGap?: number;
      }
    | undefined;
}

export interface MeasureOptions {
  readonly letterSpacing?: number;
}

export interface SystemFontOptions {
  readonly weight?: number;
  readonly italic?: boolean;
  readonly fallback?: ReadonlyArray<string>;
  readonly metrics?: FontOptions["metrics"];
}

export interface PathOptions {
  readonly size: number;
  readonly letterSpacing?: number;
  readonly x?: number;
  readonly y?: number;
}

export interface GlyphPath {
  readonly char: string;
  readonly d: string;
  readonly x: number;
  readonly advance: number;
}

export interface TextPath {
  readonly d: string;
  readonly width: number;
  readonly glyphs: ReadonlyArray<GlyphPath>;
}

interface Format {
  readonly mime: string;
  readonly css: string;
  readonly matches: (tag: number) => boolean;
}

const tag = (text: string): number =>
  text.split("").reduce((n, char) => n * 256 + char.charCodeAt(0), 0);

const FORMATS: Readonly<Record<FontFormat, Format>> = {
  ttf: {
    mime: "font/ttf",
    css: "truetype",
    matches: (t) => t === SFNT_TRUETYPE || t === tag("true"),
  },
  otf: { mime: "font/otf", css: "opentype", matches: (t) => t === SFNT_CFF },
  woff: { mime: "font/woff", css: "woff", matches: (t) => t === tag("wOFF") },
  woff2: { mime: "font/woff2", css: "woff2", matches: (t) => t === tag("wOF2") },
};

const hash = (bytes: Uint8Array): string => {
  let h = 0x81_1c_9d_c5;

  for (const byte of bytes) {
    h = Math.imul(h ^ byte, 0x01_00_01_93);
  }

  return (h >>> 0).toString(36);
};

/** Which system stack an unmeasured font is laid out like. */
type Estimate = "sans" | "serif" | "mono";

const NARROW = new Set(Array.from("iljtfI.,:;'|!()[]`"));
const WIDE = new Set(Array.from("mwMW@%"));
const DRAWS_NOTHING = /^[\s\p{Cc}\p{Cf}\u{FE00}-\u{FE0F}]$/u;

/** A character's advance as a fraction of the size, for a face svjeez has no file for. */
const estimatedEm = (char: string, kind: Estimate): number => {
  const code = char.codePointAt(0) ?? 0;

  if (code >= 0x2e_80) {
    return 1;
  }

  if (kind === "mono") {
    return 0.6;
  }
  const scale = kind === "serif" ? 0.94 : 1;

  if (char === " ") {
    return 0.28 * scale;
  }

  if (NARROW.has(char)) {
    return 0.3 * scale;
  }

  if (WIDE.has(char)) {
    return 0.86 * scale;
  }

  if (/\p{Lu}/u.test(char)) {
    return 0.68 * scale;
  }

  return (/\d/.test(char) ? 0.56 : 0.54) * scale;
};

const UNREAD: Metrics = { unitsPerEm: 1, ascent: 0.8, descent: 0.2, lineGap: 0 };

export type FontBytes = Uint8Array | ArrayBuffer;

export type FontSource = FontBytes | (() => FontBytes);

const isLazySource = (source: FontSource): source is () => FontBytes =>
  typeof source === "function";

const detectBytes = (source: FontBytes) => {
  const bytes = ArrayBuffer.isView(source) ? source : new Uint8Array(source);

  if (bytes.length < 12) {
    throw new SceneError("This font is empty or truncated.");
  }
  const signature = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);

  if (signature === tag("ttcf")) {
    throw new SceneError(
      "This is a font collection (.ttc). Extract one face to a .ttf or .otf and load that.",
    );
  }

  const format = (["ttf", "otf", "woff", "woff2"] as const).find((key) =>
    FORMATS[key].matches(signature),
  );

  if (!format) {
    throw new SceneError(`Unknown font format. font() reads ${SUPPORTED}.`);
  }

  return { bytes, format };
};

const initialized = <T>(value: T | undefined): T => {
  if (value === undefined) {
    throw new SceneError("This font did not finish loading.");
  }
  return value;
};

const fontValues = new WeakSet<object>();

export class Font {
  #sfnt: Sfnt | undefined;
  #bytes: Uint8Array;
  #loader: (() => FontBytes) | undefined;
  #loaded: boolean;
  #typesetter: Typesetter | undefined;
  readonly #embeds = new Map<
    string,
    { readonly href: `data:${string}`; readonly reason?: string; readonly dropped?: string }
  >();
  #family: string | undefined;
  #weight: number | undefined;
  #italic: boolean | undefined;
  #fallback: ReadonlyArray<string> | undefined;
  readonly subset: boolean;
  readonly ligatures: boolean;
  readonly features: ReadonlyArray<string>;
  #format: FontKind | undefined;
  #href: `data:${string}` | undefined;
  readonly #metrics: Metrics | undefined;
  readonly #options: FontOptions;
  readonly #estimate: Estimate | undefined;
  readonly #restyles = new Map<string, Font>();

  constructor(
    bytes: Uint8Array | (() => FontBytes),
    format: FontKind | undefined,
    options: FontOptions,
    estimate?: Estimate,
  ) {
    fontValues.add(this);
    this.#options = options;
    this.#estimate = estimate;
    this.#metrics = options.metrics && { unitsPerEm: 1, lineGap: 0, ...options.metrics };
    this.subset = options.subset ?? true;
    this.ligatures = options.ligatures ?? true;
    this.features = options.features ?? [];
    this.#family = options.family;
    this.#weight = options.weight;
    this.#italic = options.italic;
    this.#fallback = options.fallback;

    if (options.weight !== undefined && !(options.weight >= 1 && options.weight <= 1000)) {
      throw new SceneError(`font() needs a weight between 1 and 1000, got ${options.weight}.`);
    }

    if (isLazySource(bytes)) {
      this.#bytes = new Uint8Array(0);
      this.#loader = bytes;
      this.#loaded = false;
      this.#format = format;
    } else {
      this.#bytes = bytes;
      this.#loaded = true;
      if (format === undefined) {
        throw new SceneError("Font bytes need a font format.");
      }
      this.#init(bytes, format);
    }
  }

  #init(bytes: Uint8Array, format: FontKind): void {
    const readable = format === "ttf" || format === "otf" ? sfnt(bytes) : undefined;
    this.#sfnt = readable;
    this.#bytes = bytes;
    this.#format = format;
    this.#family =
      this.#options.family ?? (readable && name(readable, 16, 1)) ?? `font-${hash(bytes)}`;
    this.#weight = this.#options.weight ?? (readable ? weightOf(readable) : 400);
    this.#italic = this.#options.italic ?? (readable !== undefined && isItalic(readable));
    this.#fallback = this.#options.fallback ?? [
      readable && isFixedPitch(readable) ? "monospace" : "sans-serif",
    ];

    if (!(this.#weight >= 1 && this.#weight <= 1000)) {
      throw new SceneError(`font() needs a weight between 1 and 1000, got ${this.#weight}.`);
    }
    this.#href =
      format === "system" ? undefined : `data:${FORMATS[format].mime};base64,${base64(bytes)}`;
  }

  #ensure(): void {
    if (this.#loaded) {
      return;
    }
    const loader = this.#loader;
    if (!loader) {
      throw new SceneError("This font has no source to load.");
    }
    this.#loader = undefined;
    this.#loaded = true;
    const { bytes, format } = detectBytes(loader());

    this.#init(bytes, format);
  }

  get family(): string {
    if (this.#family !== undefined) {
      return this.#family;
    }
    this.#ensure();

    return initialized<string>(this.#family);
  }

  get weight(): number {
    if (this.#weight !== undefined) {
      return this.#weight;
    }
    this.#ensure();

    return initialized<number>(this.#weight);
  }

  get italic(): boolean {
    if (this.#italic !== undefined) {
      return this.#italic;
    }
    this.#ensure();

    return initialized<boolean>(this.#italic);
  }

  get fallback(): ReadonlyArray<string> {
    if (this.#fallback !== undefined) {
      return this.#fallback;
    }
    this.#ensure();

    return initialized<ReadonlyArray<string>>(this.#fallback);
  }

  get format(): FontKind {
    this.#ensure();

    return initialized(this.#format);
  }

  get href(): `data:${string}` | undefined {
    this.#ensure();

    return this.#href;
  }

  get bytes(): number {
    this.#ensure();

    return this.#href?.length ?? 0;
  }

  /** A system font at another weight or slant: it embeds nothing, so the viewer picks or synthesises that face. */
  restyled(weight: number, italic: boolean): Font {
    if (this.#format !== "system") {
      throw new SceneError(
        `${this.family} is a font file, so it can't be restyled; load the face you want.`,
      );
    }
    const key = `${weight} ${italic}`;
    const known = this.#restyles.get(key);

    if (known) {
      return known;
    }
    const made = new Font(
      this.#bytes,
      "system",
      { ...this.#options, weight, italic },
      this.#estimate,
    );

    this.#restyles.set(key, made);

    return made;
  }

  /** Whether glyph advances can be read from the file; if not, a run must bring its own `advances`. */
  get measurable(): boolean {
    this.#ensure();

    return this.#sfnt !== undefined || this.#estimate !== undefined;
  }

  /** Whether widths are a guess: this is a role's system font stack, which has no file to read. */
  get estimated(): boolean {
    return this.#estimate !== undefined;
  }

  /** Each character's advance at `size`, from the file, or a guess for a system stack and for a character the file lacks. */
  #advanceList(text: string, size: number, what: string): Array<number> {
    if (this.#estimate !== undefined) {
      const kind = this.#estimate;

      return Array.from(text, (char) => estimatedEm(char, kind) * size);
    }
    const scale = size / this.metrics.unitsPerEm;
    const kind = this.fallback.includes("monospace") ? "mono" : "sans";

    return this.#typeset(text, what).map((glyph) =>
      glyph.glyph === 0 && !DRAWS_NOTHING.test(glyph.chars)
        ? estimatedEm(glyph.chars, kind) * size
        : glyph.advance * scale,
    );
  }

  #readable(what: string): Sfnt {
    this.#ensure();

    if (!this.#sfnt) {
      throw new SceneError(
        this.#format === "system"
          ? `${what} needs a font file, and ${this.family} is only a family name the viewer supplies.`
          : `${what} needs the TTF or OTF file. A ${this.format.toUpperCase()} font embeds, but its tables are compressed.`,
        "Give the run() its advances: [...] (one per character), or load a TTF or OTF.",
      );
    }

    return this.#sfnt;
  }

  #typeset(text: string, what: string) {
    this.#typesetter ??= typesetter(this.#readable(what), this.ligatures, this.features);

    return this.#typesetter.layoutGlyphs(text);
  }

  #embedEntry(
    texts: ReadonlyArray<string>,
  ):
    | { readonly href: `data:${string}`; readonly reason?: string; readonly dropped?: string }
    | undefined {
    this.#ensure();
    const font = this.#sfnt;

    if (this.#href === undefined) {
      return undefined;
    }

    if (!this.subset) {
      return { href: this.#href };
    }

    if (!font) {
      return {
        href: this.#href,
        reason: `it is a ${this.format.toUpperCase()} file, whose tables are compressed`,
      };
    }

    if (!font.tables.has("glyf")) {
      return { href: this.#href, reason: "its outlines are CFF, which subsetting does not read" };
    }

    const key =
      [...new Set(texts.flatMap((text) => Array.from(text)))].sort().join("") +
      "\u0000" +
      texts.join("\u0000");

    let entry = this.#embeds.get(key);

    if (!entry) {
      this.#typesetter ??= typesetter(font, this.ligatures, this.features);
      const active = this.#typesetter;
      const cut = subsetWithReason(this.#bytes, font, active, texts, this.ligatures);

      entry = cut.bytes
        ? {
            href: `data:font/ttf;base64,${base64(cut.bytes)}`,
            ...(cut.dropped && { dropped: cut.dropped }),
          }
        : { href: this.#href, ...(cut.reason && { reason: cut.reason }) };
      this.#embeds.set(key, entry);
    }

    return entry;
  }

  embed(texts: ReadonlyArray<string>): `data:${string}` | undefined {
    return this.#embedEntry(texts)?.href;
  }

  /** Explains why subsetting fell back to the full font for `texts`, if it did. */
  subsetSkipReason(texts: ReadonlyArray<string>): string | undefined {
    return this.#embedEntry(texts)?.reason;
  }

  /** What a subset leaves out of this font for `texts`, if it leaves anything a viewer's own shaping would have used. */
  subsetDropped(texts: ReadonlyArray<string>): string | undefined {
    return this.#embedEntry(texts)?.dropped;
  }

  get metrics(): Metrics {
    if (this.#metrics) {
      return this.#metrics;
    }
    this.#ensure();

    return this.#sfnt ? metrics(this.#sfnt) : UNREAD;
  }

  has(char: string): boolean {
    if (char === "") {
      return false;
    }

    if (this.#estimate !== undefined) {
      return true;
    }

    this.#typesetter ??= typesetter(this.#readable("has()"), this.ligatures, this.features);

    return this.#typesetter.glyph(char) !== 0;
  }

  measure(text: string, size: number, options?: MeasureOptions): number {
    const advances = this.#advanceList(text, size, "measure()");
    const letterSpacing = options?.letterSpacing ?? 0;
    const base = advances.reduce((width, advance) => width + advance, 0);

    return base + (advances.length > 1 ? letterSpacing * (advances.length - 1) : 0);
  }

  advances(text: string, size: number): Array<number> {
    return this.#advanceList(text, size, "advances()");
  }

  get outlines(): boolean {
    this.#ensure();

    return this.#format === "ttf" && this.#sfnt !== undefined;
  }

  path(text: string, { size, x = 0, y = 0, letterSpacing = 0 }: PathOptions): TextPath {
    const font = this.#readable("path()");

    if (!this.outlines) {
      throw new SceneError(
        "path() reads TrueType outlines. This OTF stores CFF outlines, which path() does not read yet.",
      );
    }

    if (!(size > 0) || !Number.isFinite(x + y)) {
      throw new SceneError(
        `path() needs a positive size and finite coordinates, got size ${size} at ${x}, ${y}.`,
      );
    }
    const scale = size / this.metrics.unitsPerEm;
    let pen = x;

    const placedList = this.#typeset(text, "path()");

    const glyphs = placedList.map((glyph, index): GlyphPath => {
      const gap = index + 1 < placedList.length ? letterSpacing : 0;

      const placed = {
        char: glyph.chars,
        d: pathData(contours(font, glyph.glyph), scale, pen, y),
        x: pen,
        advance: glyph.advance * scale + gap,
      };

      pen += placed.advance;

      return placed;
    });

    return { d: glyphs.map((glyph) => glyph.d).join(""), width: pen - x, glyphs };
  }

  toString(): never {
    throw new SceneError("A font is not a string. Pass it whole, as in text({ font: mono }, ...).");
  }
}

export class FontFamily {
  constructor(
    readonly name: string,
    readonly faces: ReadonlyArray<Font>,
    readonly fallback: ReadonlyArray<string>,
  ) {
    fontValues.add(this);
  }

  face(weight = 400, italic = false): Font {
    const styled = this.faces.filter((face) => face.italic === italic);
    const pool = styled.length > 0 ? styled : this.faces;
    const exact = pool.find((face) => face.weight === weight);

    if (exact) {
      return exact;
    }
    const lighter = pool.filter((face) => face.weight < weight).sort((a, b) => b.weight - a.weight);
    const heavier = pool.filter((face) => face.weight > weight).sort((a, b) => a.weight - b.weight);

    const face =
      weight > 500
        ? (heavier[0] ?? lighter[0])
        : weight < 400
          ? (lighter[0] ?? heavier[0])
          : (heavier.find((candidate) => candidate.weight <= 500) ?? lighter[0] ?? heavier[0]);
    if (!face) {
      throw new SceneError("A font family needs at least one matching face.");
    }
    return face;
  }

  toString(): never {
    throw new SceneError(
      "A font family is not a string. Pass it whole, as in text({ font: geist }, ...).",
    );
  }
}

export type FontValue = Font | FontFamily;

export const isFontValue = (value: unknown): value is FontValue =>
  typeof value === "object" && value !== null && fontValues.has(value);

const escapeControl = (char: string): string => {
  const code = char.charCodeAt(0);

  return code < 0x20 || code === 0x7f ? `\\${code.toString(16)} ` : char;
};

const cssString = (text: string): string =>
  `'${Array.from(text.replaceAll(/['\\]/g, String.raw`\$&`), escapeControl).join("")}'`;

interface FontFaces {
  readonly family: string;
  readonly faces: ReadonlyArray<{ readonly name: string; readonly font: Font }>;
}

const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|math|emoji|ui-[a-z-]+)$/i;

/** The CSS family list for a font. `prefix` renames only embedded faces; system families keep their own name, and a CSS generic (`monospace`) stays a bare keyword. */
export const fontFaces = (value: FontValue, prefix = ""): FontFaces => {
  const [name, faces, fallback] =
    "faces" in value
      ? [value.name, value.faces, value.fallback]
      : [value.family, [value], value.fallback];

  const embedded = faces.some((font) => font.format !== "system");
  const bare = !embedded && GENERIC.test(name.trim());

  return {
    family:
      bare && fallback.length === 1 && fallback[0] === "sans-serif"
        ? name.trim()
        : [bare ? name.trim() : cssString((embedded ? prefix : "") + name), ...fallback].join(", "),
    faces: faces.map((font) => ({ name, font })),
  };
};

export const fontFaceRule = (
  name: string,
  font: Font,
  texts: ReadonlyArray<string> = [],
): string => {
  if (font.format === "system") {
    return "";
  }
  const reason = font.subsetSkipReason(texts);
  const dropped = font.subsetDropped(texts);

  const note = reason
    ? `/* subset-skip: ${reason.replaceAll("*/", "")} */`
    : dropped
      ? `/* subset-dropped: ${dropped.replaceAll("*/", "")} */`
      : "";

  const features =
    font.features.length > 0
      ? `;font-feature-settings:${font.features.map((feature) => `"${feature}"`).join(",")}`
      : "";

  return `@font-face{font-family:${cssString(name)};src:url(${font.embed(texts)}) format('${FORMATS[font.format].css}');font-weight:${font.weight};font-style:${cssFontStyle(font)}${features}${note}}`;
};

const SUPPORTED = Object.keys(FORMATS).join(", ");

/** The system stacks behind `fonts: "system"`: nothing is embedded, and widths are estimated. */
export const systemFonts = {
  sans: new Font(
    new Uint8Array(0),
    "system",
    {
      family: "system-ui",
      fallback: ["'Segoe UI'", "Roboto", "'Helvetica Neue'", "Arial", "sans-serif"],
      metrics: { ascent: 0.92, descent: 0.24 },
    },
    "sans",
  ),
  serif: new Font(
    new Uint8Array(0),
    "system",
    {
      family: "ui-serif",
      fallback: ["Georgia", "'Times New Roman'", "serif"],
      metrics: { ascent: 0.92, descent: 0.24 },
    },
    "serif",
  ),
  mono: new Font(
    new Uint8Array(0),
    "system",
    {
      family: "ui-monospace",
      fallback: ["'SF Mono'", "Menlo", "Consolas", "monospace"],
      metrics: { ascent: 0.92, descent: 0.24 },
    },
    "mono",
  ),
};

export const font = Object.assign(
  (source: FontSource, options: FontOptions = {}): Font => {
    if (isLazySource(source)) {
      return new Font(source, undefined, options);
    }
    const { bytes, format } = detectBytes(source);

    return new Font(bytes, format, options);
  },
  {
    load: async (source: string | URL, options: FontOptions = {}): Promise<Font> =>
      font(await readSource(source), options),
    system: (family: string, options: SystemFontOptions = {}): Font => {
      if (family.trim() === "") {
        throw new SceneError("font.system() needs a family name, got an empty string.");
      }

      return new Font(new Uint8Array(0), "system", { ...options, family });
    },
    family: (...faces: readonly [Font, ...Array<Font>]): FontFamily => {
      if (faces.length === 0) {
        throw new SceneError("font.family() needs at least one font, got none.");
      }
      const seen = new Map<string, Font>();

      for (const face of faces) {
        const key = `${face.weight} ${cssFontStyle(face)}`;

        if (seen.has(key)) {
          throw new SceneError(
            `font.family() got two ${face.italic ? "italic" : "upright"} faces of weight ${face.weight}. Each weight, upright and italic, needs its own file.`,
          );
        }
        seen.set(key, face);
      }

      return new FontFamily(faces[0].family, faces, faces[0].fallback);
    },
  },
);
