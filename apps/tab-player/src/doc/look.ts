import type { TabColors } from "@svjeez/tab";
import { Schema } from "effect";

/** A hex color such as "#e8751a". */
export const Hex = Schema.String.pipe(
  Schema.refine(
    (value): value is `#${string}` => /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value),
    { message: 'Give a hex color such as "#e8751a".' },
  ),
);
export type Hex = typeof Hex.Type;

export const PartLook = Schema.Struct({
  color: Schema.optionalKey(Hex),
  opacity: Schema.optionalKey(Schema.Finite),
  width: Schema.optionalKey(Schema.Finite),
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
    Schema.Struct({ color: Schema.optionalKey(Hex), opacity: Schema.optionalKey(Schema.Finite) }),
  ),
});
export type Look = typeof Look.Type;
export type PartLook = typeof PartLook.Type;

/** Strings and rhythm a step quieter than the numbers, and the measure playing shaded a neutral grey. */
export const DEFAULT_LOOK: Look = {
  style: {
    strings: { opacity: 0.55 },
    bars: { opacity: 0.75 },
    stems: { opacity: 0.7 },
    beams: { opacity: 0.7 },
    flags: { opacity: 0.7 },
    dots: { opacity: 0.7 },
    measure: { color: "#8e8e93", opacity: 0.07 },
    cursor: { width: 2 },
    measureNumbers: { opacity: 0.7 },
  },
  selection: { opacity: 0.16 },
};

export const RHYTHM = ["stems", "beams", "flags", "dots"] as const;

/** Reads a look from JSON text. Unknown palette colors are errors; the library checks part names when it draws. */
export const parseLook = Schema.decodeUnknownResult(Schema.fromJsonString(Look), {
  onExcessProperty: "error",
});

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
