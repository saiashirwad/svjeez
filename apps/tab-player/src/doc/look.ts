import type { TabColors } from "@svjeez/tab";
import { Schema } from "effect";

const Hex = Schema.TemplateLiteral(["#", Schema.String]);
type Hex = typeof Hex.Type;

export const PartLook = Schema.Struct({
  color: Schema.optionalKey(Hex),
  opacity: Schema.optionalKey(Schema.Number),
  width: Schema.optionalKey(Schema.Number),
});

/**
 * How the tab looks: palette overrides and per-part style, exactly the `colors` and `style` the library takes, and the
 * selection overlay, whose color is the page's `--select` unless set.
 */
export const Look = Schema.Struct({
  colors: Schema.optionalKey(
    Schema.Struct({
      ink: Schema.optionalKey(Hex),
      line: Schema.optionalKey(Hex),
      muted: Schema.optionalKey(Hex),
      accent: Schema.optionalKey(Hex),
    }),
  ),
  style: Schema.optionalKey(Schema.Record(Schema.String, PartLook)),
  selection: Schema.optionalKey(
    Schema.Struct({ color: Schema.optionalKey(Hex), opacity: Schema.optionalKey(Schema.Number) }),
  ),
});
export type Look = typeof Look.Type;
export type PartLook = typeof PartLook.Type;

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
  colors: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  selection: Schema.optionalKey(
    Schema.Struct({
      color: Schema.optionalKey(Schema.String),
      opacity: Schema.optionalKey(Schema.Number),
    }),
  ),
  style: Schema.optionalKey(
    Schema.Record(
      Schema.String,
      Schema.Struct({
        color: Schema.optionalKey(Schema.String),
        opacity: Schema.optionalKey(Schema.Number),
        width: Schema.optionalKey(Schema.Number),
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
    ...(selection && {
      selection: {
        ...(selection.opacity !== undefined && { opacity: selection.opacity }),
        ...(selection.color !== undefined && { color: hexOf("selection.color", selection.color) }),
      },
    }),
    style: Object.fromEntries(
      Object.entries(style).map(([name, { color, ...rest }]): [string, PartLook] => [
        name,
        { ...rest, ...(color !== undefined && { color: hexOf(`style.${name}.color`, color) }) },
      ]),
    ),
  };
};

/** The look with one part's style changed. */
export const withPart = (look: Look, names: ReadonlyArray<string>, change: PartLook): Look => ({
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
