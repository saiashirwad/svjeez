/**
 * What Dori is worked with: yarns, colourways, cloths and dyes, as plain data. A choice of each is a look; the card
 * turns it into embroidery, and toneCSS turns its colours into the CSS the card is painted with.
 */
import type { Color, Hex } from "svjeez";
import { silk } from "./embroidery.ts";

/** The five threads every pattern is worked in, named for their place in a phulkari. */
export const SLOTS = ["gold", "saffron", "ivory", "magenta", "green"] as const;
export type Slot = (typeof SLOTS)[number];

/** A silk's four tones, darkest first. */
export const TONES = ["deep", "base", "light", "glint"] as const;

/** What a yarn lays over its floats: wool's fuzz, the twist of a plied cotton, or metal couched down. */
export type Finish = "none" | "fuzz" | "twist" | "couch";

/** How a thread lies: how thick, how long a float, how much it shines, and its finish. */
export const YARNS = {
  silk: { name: "Pat silk", pitch: 2.3, float: 15, sheen: 1, finish: "none" },
  wool: { name: "Crewel wool", pitch: 3.6, float: 7, sheen: 0.25, finish: "fuzz" },
  perle: { name: "Perle cotton", pitch: 2.9, float: 10, sheen: 0.6, finish: "twist" },
  zari: { name: "Zari", pitch: 1.7, float: 18, sheen: 1, finish: "couch" },
  chunky: { name: "Chunky wool", pitch: 5.2, float: 6, sheen: 0.15, finish: "fuzz" },
} as const satisfies Record<
  string,
  { name: string; pitch: number; float: number; sheen: number; finish: Finish }
>;
export const FINISHES = {
  none: "smooth",
  fuzz: "fuzzy",
  twist: "twisted",
  couch: "couched",
} as const;

/** A thread of a colourway: all four tones picked by hand, or only a base the others are derived from. */
export type Skein = Readonly<Record<(typeof TONES)[number], Hex>> | { readonly base: Hex };

type Way = { readonly name: string } & Record<Slot, Skein>;

/** Colourways: a skein for each slot. */
export const WAYS = {
  classic: { name: "Phulkari", ...silk },
  vegdye: {
    name: "Vegetable dye",
    gold: { base: "#B98C47" },
    saffron: { base: "#AE5833" },
    ivory: { base: "#D9CCAD" },
    magenta: { base: "#A0465B" },
    green: { base: "#677C53" },
  },
  rani: {
    name: "Rani & emerald",
    gold: { base: "#E0A21C" },
    saffron: { base: "#E4573D" },
    ivory: { base: "#F3E9D6" },
    magenta: { base: "#D2236E" },
    green: { base: "#167A57" },
  },
  indigo: {
    name: "Indigo & ivory",
    gold: { base: "#E6D8B8" },
    saffron: { base: "#C4683A" },
    ivory: { base: "#F6F0E2" },
    magenta: { base: "#5B79B8" },
    green: { base: "#3E6E8C" },
  },
  metal: {
    name: "Gold & silver",
    gold: { deep: "#6E4E14", base: "#B8892E", light: "#E9C462", glint: "#FFF1B8" },
    saffron: { deep: "#6E3A14", base: "#B0662A", light: "#DE9550", glint: "#FFD7A0" },
    ivory: { deep: "#6F6F72", base: "#A9AAAE", light: "#D9DADD", glint: "#FFFFFF" },
    magenta: { deep: "#5E1F3A", base: "#9C3B62", light: "#CF6C92", glint: "#F6B8CF" },
    green: { deep: "#2E4A36", base: "#4D7556", light: "#7FA787", glint: "#C3E0C8" },
  },
  tonal: {
    name: "Tone on tone",
    gold: { base: "#D9A243" },
    saffron: { base: "#C98A3A" },
    ivory: { base: "#F1DDA8" },
    magenta: { base: "#B8782E" },
    green: { base: "#A8873F" },
  },
  blush: {
    name: "Blush & sage",
    gold: { base: "#E7C79A" },
    saffron: { base: "#E39C86" },
    ivory: { base: "#FBF3EA" },
    magenta: { base: "#D77F98" },
    green: { base: "#86A58A" },
  },
  monsoon: {
    name: "Monsoon",
    gold: { base: "#D8B13A" },
    saffron: { base: "#D9783A" },
    ivory: { base: "#EDE6D2" },
    magenta: { base: "#2E8C8A" },
    green: { base: "#4F7F3C" },
  },
} as const satisfies Record<string, Way>;
/** The dyes of the ground cloth. */
export const GROUNDS = {
  madder: { name: "Madder", c: "#4A1D28" },
  indigo: { name: "Indigo", c: "#1D2747" },
  kohl: { name: "Kohl", c: "#17141A" },
  forest: { name: "Forest", c: "#1E3427" },
  plum: { name: "Plum", c: "#3A1E3E" },
  peacock: { name: "Peacock", c: "#123F44" },
  haldi: { name: "Haldi", c: "#B8862A" },
  mul: { name: "Ivory", c: "#EFE5D0" },
  rose: { name: "Rose", c: "#E8C7C2" },
} as const satisfies Record<string, { name: string; c: Color }>;
/** A noise laid over the dye in neutral black and white, so any dye shows it: mostly shade, with sparse highlights. */
export interface Grain {
  /** Noise cycles per unit along x and y; stretched one way, it reads as threads running the other. */
  readonly frequency: readonly [number, number];
  readonly seed: number;
  readonly octaves: number;
  readonly stops: ReadonlyArray<readonly [number, Color]>;
}

/** The weave of a cloth: a fine tile of its structure, the noise that makes it irregular, and its sheen. */
export interface Weave {
  readonly name: string;
  readonly tile?: {
    readonly size: readonly [number, number];
    /** Solid marks of the tile, as [path, colour]: the cells of the plain weave, chanderi's woven buti. */
    readonly marks: ReadonlyArray<readonly [string, Color]>;
  };
  readonly grain: ReadonlyArray<Grain>;
  /** A soft light across the cloth corner to corner, as stops from its top left to its bottom right. */
  readonly sheen?: ReadonlyArray<readonly [number, Color]>;
}

/** A plain weave's cells: over and under, `CELLS` the crowns of the warp, `UNDER` the shadow between. */
const CELLS = "M0 0H2V2H0ZM2 2H4V4H2Z";
const UNDER = "M2 0H4V2H2ZM0 2H2V4H0Z";

/** A ramp of shade with only the top of the noise catching the light. */
const shade = (dark: Color, glint: Color): Grain["stops"] => [
  [0, dark],
  [0.5, "#00000000"],
  [0.72, "#FFFFFF00"],
  [1, glint],
];

export const WEAVES = {
  khaddar: {
    name: "Khaddar",
    tile: {
      size: [6, 6],
      marks: [
        ["M0 0H3V3H0ZM3 3H6V6H3Z", "#FFFFFF08"],
        ["M3 0H6V3H3ZM0 3H3V6H0Z", "#0000001A"],
      ],
    },
    grain: [
      { frequency: [0.03, 0.55], seed: 3, octaves: 2, stops: shade("#00000050", "#FFFFFF26") },
      { frequency: [0.55, 0.03], seed: 8, octaves: 2, stops: shade("#00000040", "#FFFFFF1C") },
    ],
  },
  mulmul: {
    name: "Mulmul",
    tile: { size: [2, 2], marks: [["M0 0H1V1H0ZM1 1H2V2H1Z", "#FFFFFF08"]] },
    grain: [{ frequency: [0.7, 0.7], seed: 5, octaves: 1, stops: shade("#00000018", "#FFFFFF12") }],
  },
  silk: {
    name: "Raw silk",
    grain: [
      { frequency: [0.012, 0.3], seed: 11, octaves: 2, stops: shade("#00000058", "#FFFFFF4A") },
      { frequency: [0.15, 0.9], seed: 4, octaves: 1, stops: shade("#00000024", "#FFFFFF16") },
    ],
    sheen: [
      [0, "#FFFFFF00"],
      [0.42, "#FFFFFF10"],
      [0.58, "#FFFFFF00"],
      [1, "#00000030"],
    ],
  },
  linen: {
    name: "Linen",
    tile: {
      size: [4, 4],
      marks: [
        [CELLS, "#FFFFFF08"],
        [UNDER, "#0000001C"],
      ],
    },
    grain: [
      { frequency: [0.02, 0.6], seed: 21, octaves: 2, stops: shade("#00000060", "#FFFFFF30") },
      { frequency: [0.6, 0.02], seed: 17, octaves: 2, stops: shade("#00000060", "#FFFFFF26") },
    ],
  },
  velvet: {
    name: "Velvet",
    // Pile, not weave: matte and deep. It drinks the light, so the dye goes darker where the pile stands and only
    // a little lighter where it was brushed flat; no shine. A dense soft grain, and the edges falling into shadow.
    grain: [
      {
        frequency: [0.004, 0.006],
        seed: 9,
        octaves: 2,
        stops: [
          [0, "#00000050"],
          [0.55, "#00000018"],
          [1, "#FFFFFF08"],
        ],
      },
      { frequency: [1.4, 1.4], seed: 2, octaves: 2, stops: shade("#00000030", "#FFFFFF08") },
    ],
    sheen: [
      [0, "#00000040"],
      [0.5, "#00000000"],
      [1, "#00000040"],
    ],
  },
  chanderi: {
    name: "Chanderi",
    tile: {
      size: [22, 22],
      marks: [
        ["M0 0H22V.5H0ZM0 11H22V11.5H0ZM0 0H.5V22H0ZM11 0H11.5V22H11Z", "#FFFFFF16"],
        ["M5.5 3.5 7.5 5.5 5.5 7.5 3.5 5.5Z", "#E9BA6299"],
        ["M16.5 14.5 18.5 16.5 16.5 18.5 14.5 16.5Z", "#E9BA6299"],
      ],
    },
    grain: [
      { frequency: [0.45, 0.45], seed: 6, octaves: 1, stops: shade("#00000000", "#FFFFFF2A") },
    ],
  },
} as const satisfies Record<string, Weave>;
export type WeaveId = keyof typeof WEAVES;

/** How fast the needle works the card: the seconds the whole card takes. */
export const PACES = { slow: 30, steady: 16, quick: 8 } as const;
export type Pace = keyof typeof PACES;

/** How readily each thread fades with age: red dyes go first, greens turn, gold and ivory keep best. */
export const FADES = {
  gold: 0.8,
  saffron: 1,
  ivory: 0.5,
  magenta: 1.2,
  green: 1.1,
} as const satisfies Record<Slot, number>;

/** How readily the cloth's own dye fades. */
export const GROUND_FADE = 0.7;

/** A colour as CSS after `age` (0 new to 1 decades old) at a dye's `rate`: paler, duller and a little yellowed. */
export const aged = (css: string, age: number, rate: number) =>
  age === 0
    ? css
    : `color-mix(in oklab, ${css}, oklch(from ${css} calc(l + 0.1) calc(c * 0.45) 85) ${(age * rate * 42).toFixed(1)}%)`;

/**
 * Each of a slot's tones as CSS: a skein's own tones, or tones derived from its base in OKLCH; then pulled toward
 * the base as the sheen drops, since matte yarn barely changes with the angle of its floats.
 */
export const tonesOf = (
  skein: Skein,
  slot: Slot,
  sheen: number,
  age = 0,
): Array<readonly [name: string, css: string]> => {
  const derive = (dl: number, dc: number) =>
    `oklch(from ${skein.base} calc(l + ${dl}) calc(c * ${dc}) h)`;
  const raw =
    "deep" in skein
      ? skein
      : {
          deep: derive(-0.14, 0.95),
          base: skein.base,
          light: derive(0.07, 1.02),
          glint: derive(0.15, 0.9),
        };
  return TONES.map((tone) => [
    `${slot}-${tone}`,
    aged(
      `color-mix(in oklab, ${raw.base}, ${raw[tone]} ${Math.round(sheen * 100)}%)`,
      age,
      FADES[slot],
    ),
  ]);
};

/** A slot's tones as custom properties, for a style attribute. */
export const toneCSS = (skein: Skein, slot: Slot, sheen: number, age: number) =>
  tonesOf(skein, slot, sheen, age)
    .map(([name, css]) => `--${name}: ${css};`)
    .join("");
