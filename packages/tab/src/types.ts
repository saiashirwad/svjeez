import type { FontValue, Paint, Vec } from "svjeez";

/** A note value: 1 is a whole note, 4 a quarter, 32 a thirty-second. */
export type Duration = 1 | 2 | 4 | 8 | 16 | 32;

export interface Note {
  /** 1 is the highest string. */
  readonly string: number;
  /** A fret, or `"x"` for a dead note. */
  readonly fret: number | "x";
  readonly ghost?: boolean;
  readonly harmonic?: boolean;
  /** Held over from the note before it on this string. */
  readonly tied?: boolean;
  /** Joins this note to the next one on its string: a hammer-on or pull-off, or a slide. */
  readonly to?: "slur" | "slide";
  /** Bend in tones: 0.5 is a half step, 1 a full step. */
  readonly bend?: number;
  readonly vibrato?: boolean;
}

export interface Tuplet {
  /** How many notes the group plays... */
  readonly count: number;
  /** ...in the time of this many. */
  readonly in: number;
}

/** One rhythmic event. A beat with no notes is a rest. */
export interface Beat {
  readonly duration: Duration;
  readonly dots: number;
  readonly tuplet?: Tuplet;
  readonly notes: ReadonlyArray<Note>;
}

export interface Measure {
  readonly beats: ReadonlyArray<Beat>;
}

export interface Score {
  readonly measures: ReadonlyArray<Measure>;
}

export interface TabMeasure {
  readonly size: Vec;
  /** When the cursor reaches the end, in scene seconds; only when the tab plays. */
  readonly end?: number;
}

/** The base palette. */
export interface TabColors {
  /** Fret numbers, rests and technique marks. */
  readonly ink: Paint;
  /** Strings, barlines, stems, beams, flags and dots. */
  readonly line: Paint;
  /** Measure numbers, tuning and tuplet numbers. */
  readonly muted: Paint;
  /** The cursor, the note playing, and the measure playing. */
  readonly accent: Paint;
}

/**
 * The parts of a tab `style` can change. Each takes its color from the palette (in brackets) unless styled:
 * strings, bars, stems, beams, flags, dots (line); frets, rests, slurs, ties, slides, bends, bendLabels, vibrato (ink);
 * measureNumbers, tuning, tuplets (muted); cursor, playing, measure (accent). `playing` colors the note under the
 * cursor; `measure` shades the measure playing and is off until given an opacity.
 */
export type TabPart =
  | "strings"
  | "bars"
  | "frets"
  | "stems"
  | "beams"
  | "flags"
  | "dots"
  | "rests"
  | "slurs"
  | "ties"
  | "slides"
  | "bends"
  | "bendLabels"
  | "vibrato"
  | "measureNumbers"
  | "tuning"
  | "tuplets"
  | "cursor"
  | "playing"
  | "measure";

export interface PartStyle {
  readonly color?: Paint;
  /** From 0 (hidden) to 1. Lower it to quiet a part, such as `strings: { opacity: 0.5 }`. */
  readonly opacity?: number;
  /** Line width in pixels, for parts drawn with lines. */
  readonly width?: number;
}

export type TabStyle = { readonly [P in TabPart]?: PartStyle };

export interface TabProps {
  /** The tab, in the text form `parse()` reads, or a parsed score. */
  readonly score: string | Score;
  readonly font: FontValue;
  /** Width to fill; measures wrap onto new lines past it. */
  readonly width: number;
  /** The palette every part draws from unless `style` says otherwise. */
  readonly colors: TabColors;
  /** Per-part color, opacity and line width; see `TabPart` for the parts and what each defaults to. */
  readonly style?: TabStyle;
  readonly at?: Vec;
  /** Fret number size; everything else scales with it. Default 12. */
  readonly size?: number;
  /** Tuning, highest string first. Its length sets the string count. Default standard six-string. */
  readonly tuning?: ReadonlyArray<string>;
  /** Moves a cursor through the tab at `bpm` quarter notes a minute, from `start` seconds. */
  readonly play?: {
    readonly start: number;
    readonly bpm: number;
    /**
     * Runs the cursor on a page-driven clock of this name, so page code can play, pause and seek it
     * (`player()` from `@svjeez/tab/page`). Without it the cursor just plays once in the SVG.
     */
    readonly clock?: string;
  };
  readonly key?: string;
}
