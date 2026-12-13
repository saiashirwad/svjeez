import type { FontValue, Paint, SceneElement, Vec } from "svjeez";
import type { Chord, Degree, Key, Pitch, ScaleDegree } from "./theory.ts";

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
  /**
   * A chord symbol, such as "Am7", in effect from this beat until the next beat that names one; "-" ends it. Written
   * `@Am7` in tab text and drawn above the staff.
   */
  readonly chord?: string;
  /** A key, such as "E" or "F#m", in effect from this beat until the next that names one. Written `@key:F#m`. */
  readonly key?: string;
}

export interface Measure {
  readonly beats: ReadonlyArray<Beat>;
  /**
   * A multiplier of the measure's natural width, 1 or more: 2 asks for twice the room it takes as laid out. A measure
   * only grows, never shrinks, and stays on one line. Written `@width:1.5` in tab text.
   */
  readonly width?: number;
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
 * measureNumbers, tuning, tuplets, harmonics (muted); cursor, playing, measure (accent). `playing` colors the note under the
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
  | "harmonics"
  | "cursor"
  | "playing"
  | "measure"
  | "chordNames";

export interface PartStyle {
  readonly color?: Paint;
  /** From 0 (hidden) to 1. Lower it to quiet a part, such as `strings: { opacity: 0.5 }`. */
  readonly opacity?: number;
  /** Line width in pixels, for parts drawn with lines. */
  readonly width?: number;
}

export type TabStyle = { readonly [P in TabPart]?: PartStyle };

/** What a `notes` callback knows about one note. */
export interface NoteInfo {
  readonly note: Note;
  readonly beat: Beat;
  /** The beat's number across the whole tab, from 0, as selections and the timeline count. */
  readonly index: number;
  /** The measure's number, from 0. */
  readonly measure: number;
  /** The pitch it sounds, as a MIDI number; none for a dead note. */
  readonly pitch: Pitch | undefined;
  /** Its name without the octave, such as "A" or "C#". */
  readonly name: string | undefined;
  /** The chord in effect: the last `@` chord marker before this beat, or else the chord the beat's notes spell. */
  readonly chord: Chord | undefined;
  /** The chord this beat's own notes spell, when they spell one. */
  readonly spelled: Chord | undefined;
  /** This note's degree over the chord in effect: "R", "b3", "5" and so on. */
  readonly degree: Degree | undefined;
  /** The key in effect: the last `@key:` marker before this beat. */
  readonly key: Key | undefined;
  /** This note's degree in that key, counted from the tonic: "1", "b3", "5" and so on. */
  readonly scaleDegree: ScaleDegree | undefined;
  /** Open-string pitches, highest string first. */
  readonly tuning: ReadonlyArray<Pitch>;
}

/** A mark drawn behind a note's number. Every part is optional. */
export interface MarkStyle {
  /** Default: the edge's color. */
  readonly fill?: Paint;
  /** Default 0.22: a tint the number stays readable over. */
  readonly fillOpacity?: number;
  /** Default: the fill's color. */
  readonly edge?: Paint;
  /** Default 0.6; 0 draws no edge. */
  readonly edgeOpacity?: number;
  /** In pixels. Default 1. */
  readonly edgeWidth?: number;
  /** Default "pill". An underline draws only the edge, under the number. */
  readonly shape?: "pill" | "box" | "circle" | "underline";
}

/**
 * How one note is drawn, as a `notes` callback asks. Each part is separate and anything left out keeps the tab's
 * style: `{ color }` recolors only the number, `{ mark: "#e8751a" }` only tints behind it, `{ label: "R" }` only
 * renames it.
 */
export interface NoteLook {
  /** The number's color. */
  readonly color?: Paint;
  /** The number's opacity. */
  readonly opacity?: number;
  /** Shown in place of the fret, such as "R" or "b3". */
  readonly label?: string;
  /** A mark behind the number: a color for the default translucent pill, or a full style. */
  readonly mark?: Paint | MarkStyle;
}

/** One line of a tab drawn on its own, from `tabRows()`. */
export interface TabRow {
  readonly index: number;
  /** The first and last measure on the row, counted from 0. */
  readonly measures: readonly [first: number, last: number];
  /**
   * Where the row's band starts, in the coordinates `tab()` draws in (`at` included), and how tall it is. Bands
   * meet: each runs to the next row's top, the last to the tab's height, and the row draws nothing outside its own.
   */
  readonly top: number;
  readonly height: number;
  /**
   * Names everything the row's pixels depend on, wherever the band sits: its beats and their harmony, the layout,
   * size, tuning, look and font. Two rows with one key draw the same, so a drawing kept by key can be shown again.
   */
  readonly key: string;
  /** The row's marks, where `tab()` puts them: offset the scene by `-top` to draw just the band. */
  readonly draw: () => SceneElement;
}

/** What a page draws over a tab's rows while it plays, as CSS colors; a mark the look turns off is missing. */
export interface PlayMarks {
  /** A bar through the staff at the time playing: `above` the top string, `height` tall. */
  readonly cursor?: {
    readonly fill: string;
    readonly opacity: number;
    readonly width: number;
    readonly above: number;
    readonly height: number;
  };
  /** A band behind the measure playing, `pad` above and below the staff. */
  readonly measure?: { readonly fill: string; readonly opacity: number; readonly pad: number };
  /** The color of the notes sounding. */
  readonly playing?: { readonly fill: string };
}

export interface TabRows {
  /** The whole tab's size, as `measureTab()` gives it. */
  readonly size: Vec;
  readonly rows: ReadonlyArray<TabRow>;
  readonly marks: PlayMarks;
}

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
  /**
   * Restyles single notes: called once per note with its pitch, the chord its beat spells and its degree, it returns a
   * color, a marker behind the number, or a label in place of the fret. Mark every root, color thirds, or show degrees.
   */
  readonly notes?: (info: NoteInfo) => NoteLook | undefined;
  readonly at?: Vec;
  /** Fret number size; everything else scales with it. Default 12. */
  readonly size?: number;
  /** Tuning, highest string first. Its length sets the string count. Default standard six-string. */
  readonly tuning?: ReadonlyArray<string>;
  /** Pixels of room kept between the bottom string and the stems, for a page to set its own marks in, such as each note's degree. Default 0. */
  readonly roomBelow?: number;
  /** Pixels of room kept between the chord symbols and the top string, for a page to set its own marks in, such as a bracket over the notes. Default 0. */
  readonly roomAbove?: number;
  /** The number of the first measure, from 0: a tab of measures taken from the middle of a piece counts on from it. Default 0. */
  readonly firstMeasure?: number;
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
