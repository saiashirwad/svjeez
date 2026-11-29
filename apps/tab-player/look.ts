import type { PartStyle, TabColors } from "@svjeez/tab";
import { Schema } from "effect";

type Hex = `#${string}`;

/** How the tab looks: palette overrides and per-part style, exactly the `colors` and `style` the library takes. */
export interface Look {
  readonly colors?: Partial<Record<keyof TabColors, Hex>>;
  readonly style?: Readonly<Record<string, PartStyle>>;
  /** The selection overlay; the color is the page's `--select` unless set. */
  readonly selection?: { readonly color?: Hex; readonly opacity?: number };
}

/** Strings and rhythm a step quieter than the numbers, and the measure playing shaded. */
export const DEFAULT_LOOK: Look = {
  style: {
    strings: { opacity: 0.55 },
    bars: { opacity: 0.75 },
    stems: { opacity: 0.7 },
    beams: { opacity: 0.7 },
    flags: { opacity: 0.7 },
    dots: { opacity: 0.7 },
    measure: { opacity: 0.07 },
    cursor: { width: 2 },
  },
  selection: { opacity: 0.16 },
};

export const RHYTHM = ["stems", "beams", "flags", "dots"] as const;

const COLORS: ReadonlyArray<keyof TabColors> = ["ink", "line", "muted", "accent"];

const isHex = (value: string): value is Hex =>
  /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value);

const Config = Schema.Struct({
  colors: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  selection: Schema.optional(
    Schema.Struct({
      color: Schema.optional(Schema.String),
      opacity: Schema.optional(Schema.Number),
    }),
  ),
  style: Schema.optional(
    Schema.Record(
      Schema.String,
      Schema.Struct({
        color: Schema.optional(Schema.String),
        opacity: Schema.optional(Schema.Number),
        width: Schema.optional(Schema.Number),
      }),
    ),
  ),
});

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Config));

const hexOf = (where: string, value: string): Hex => {
  if (!isHex(value)) {
    throw new Error(`${where} is "${value}"; give a hex color such as "#e8751a".`);
  }

  return value;
};

/** Reads a look from JSON text. The library checks the part names and ranges when it draws. */
export const parseLook = (text: string): Look => {
  const { colors = {}, style = {}, selection } = decode(text);
  const palette: Partial<Record<keyof TabColors, Hex>> = {};

  for (const [name, value] of Object.entries(colors)) {
    const key = COLORS.find((c) => c === name);

    if (!key) {
      throw new Error(`colors.${name} is not a palette color; use ${COLORS.join(", ")}.`);
    }
    palette[key] = hexOf(`colors.${name}`, value);
  }

  return {
    colors: palette,
    selection: selection && {
      ...(selection.opacity !== undefined && { opacity: selection.opacity }),
      ...(selection.color !== undefined && { color: hexOf("selection.color", selection.color) }),
    },
    style: Object.fromEntries(
      Object.entries(style).map(([name, { color, ...rest }]): [string, PartStyle] => [
        name,
        { ...rest, ...(color !== undefined && { color: hexOf(`style.${name}.color`, color) }) },
      ]),
    ),
  };
};

/** The look with one part's style changed. */
export const withPart = (look: Look, names: ReadonlyArray<string>, change: PartStyle): Look => ({
  ...look,
  style: {
    ...look.style,
    ...Object.fromEntries(names.map((name) => [name, { ...look.style?.[name], ...change }])),
  },
});

export const withColor = (look: Look, name: keyof TabColors, color: Hex | undefined): Look => {
  const { [name]: _, ...rest } = look.colors ?? {};

  return { ...look, colors: color ? { ...rest, [name]: color } : rest };
};

/** The look with the selection's color or opacity changed. */
export const withSelection = (look: Look, change: NonNullable<Look["selection"]>): Look => ({
  ...look,
  selection: { ...look.selection, ...change },
});
