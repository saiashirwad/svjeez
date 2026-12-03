import type { Paint } from "svjeez";
import { SceneError } from "svjeez/render";
import type { TabColors, TabPart, TabStyle } from "./types.ts";

/** A part of the tab as it is drawn: its paint, its opacity, and for lines, their width in pixels. */
export interface Ink {
  readonly paint: Paint;
  readonly opacity: number;
  readonly width: number;
}

/** Each part's palette color, opacity and line width when `style` says nothing about it. */
const DEFAULTS = {
  strings: ["line", 1, 1],
  bars: ["line", 1, 1],
  frets: ["ink", 1, 0],
  stems: ["line", 1, 1],
  beams: ["line", 1, 0],
  flags: ["line", 1, 0],
  dots: ["line", 1, 0],
  rests: ["ink", 1, 0],
  slurs: ["ink", 1, 1.1],
  ties: ["ink", 1, 1.1],
  slides: ["ink", 1, 1.1],
  bends: ["ink", 1, 1.1],
  bendLabels: ["ink", 1, 0],
  vibrato: ["ink", 0.85, 1.3],
  measureNumbers: ["muted", 1, 0],
  tuning: ["muted", 1, 0],
  tuplets: ["muted", 1, 1],
  harmonics: ["muted", 1, 1],
  cursor: ["accent", 0.85, 2],
  playing: ["accent", 1, 0],
  measure: ["accent", 0, 0],
  chordNames: ["ink", 1, 0],
} as const satisfies {
  readonly [P in TabPart]: readonly [color: keyof TabColors, opacity: number, width: number];
};

export type Inks = { readonly [P in TabPart]: Ink };

/** Every part's ink: the palette, then whatever `style` overrides. */
export const inksOf = (colors: TabColors, style: TabStyle = {}): Inks => {
  const unknown = Object.keys(style).find((part) => !(part in DEFAULTS));

  if (unknown !== undefined) {
    throw new SceneError(
      `style has a part called "${unknown}", which a tab does not draw.`,
      `Style one of: ${Object.keys(DEFAULTS).join(", ")}.`,
    );
  }

  const ink = (part: TabPart): Ink => {
    const [color, opacity, width] = DEFAULTS[part];
    const own = style[part] ?? {};
    const chosen = {
      paint: own.color ?? colors[color],
      opacity: own.opacity ?? opacity,
      width: own.width ?? width,
    };

    if (!(chosen.opacity >= 0 && chosen.opacity <= 1)) {
      throw new SceneError(
        `style.${part}.opacity is ${chosen.opacity}.`,
        "Give an opacity from 0 to 1.",
      );
    }
    if (!(chosen.width >= 0 && Number.isFinite(chosen.width))) {
      throw new SceneError(
        `style.${part}.width is ${chosen.width}.`,
        "Give a width in pixels, 0 or more.",
      );
    }

    return chosen;
  };

  return {
    strings: ink("strings"),
    bars: ink("bars"),
    frets: ink("frets"),
    stems: ink("stems"),
    beams: ink("beams"),
    flags: ink("flags"),
    dots: ink("dots"),
    rests: ink("rests"),
    slurs: ink("slurs"),
    ties: ink("ties"),
    slides: ink("slides"),
    bends: ink("bends"),
    bendLabels: ink("bendLabels"),
    vibrato: ink("vibrato"),
    measureNumbers: ink("measureNumbers"),
    tuning: ink("tuning"),
    tuplets: ink("tuplets"),
    harmonics: ink("harmonics"),
    cursor: ink("cursor"),
    playing: ink("playing"),
    measure: ink("measure"),
    chordNames: ink("chordNames"),
  };
};

/** Where a line of this width sits so it covers whole pixels: odd widths on a pixel's middle, even ones on its edge. */
export const snapOf = (width: number) => (Math.round(width) % 2 === 1 ? 0.5 : 0);
