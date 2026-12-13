import { lengthOf } from "./parse.ts";
import type { Beat, Duration, Score } from "./types.ts";

/** How much wider than an eighth each note value sits, so spacing follows the rhythm. */
const WEIGHT: Readonly<Record<Duration, number>> = {
  1: 2.6,
  2: 1.9,
  4: 1.4,
  8: 1,
  16: 0.8,
  32: 0.7,
};

/** Distances in multiples of the fret number size. */
export const SPACING = {
  string: 1.1,
  /** Room over the top string for its numbers and slurs; measure numbers sit just above it. */
  floor: 0.75,
  number: 0.55,
  bend: 0.65,
  chord: 1.3,
  above: 0.3,
  below: 4.2,
  between: 0.9,
  pad: 1.4,
  unit: 2.3,
  /** The narrowest a measure is drawn, so one with a beat or two never collapses. */
  measure: 6,
  /** The least room between two beats' marks, and between a mark and a barline. */
  clear: 0.35,
} as const;

/** How far a beat's marks reach left and right of its x. */
export interface Extent {
  readonly left: number;
  readonly right: number;
}

export interface PlacedBeat {
  readonly beat: Beat;
  /** Where its notes and stem sit. */
  readonly x: number;
  readonly width: number;
  /** When it starts, in whole notes from the top of the tab. */
  readonly start: number;
}

export interface PlacedMeasure {
  readonly index: number;
  readonly left: number;
  readonly right: number;
  readonly beats: ReadonlyArray<PlacedBeat>;
}

/** Heights above the top string, in pixels, of the lanes a line needs. */
export interface Lanes {
  readonly number: number;
  readonly vibrato?: number;
  /** Where the bottom of the "Harm." label sits, for lines with harmonics. */
  readonly harmonic?: number;
  /** Where the lowest bend arrow ends; each further bend amount in a beat ends one lane higher. */
  readonly bend?: number;
  /** The baseline of chord names, highest of all, so bends never reach into them. */
  readonly chord?: number;
}

export interface System {
  /** Where the room this line owns starts: the line above's room ends here, and this line's marks stay below it. */
  readonly band: number;
  /** The highest string's y. */
  readonly top: number;
  readonly lanes: Lanes;
  readonly measures: ReadonlyArray<PlacedMeasure>;
}

export interface Layout {
  readonly systems: ReadonlyArray<System>;
  /** At least the width asked for; more when a measure cannot fit in it. */
  readonly width: number;
  readonly height: number;
  /** Between two strings, in whole pixels so lines land on the pixel grid. */
  readonly gap: number;
  /** The highest string to the lowest. */
  readonly staff: number;
  readonly left: number;
}

interface Draft {
  readonly index: number;
  readonly beats: ReadonlyArray<Beat>;
  readonly starts: ReadonlyArray<number>;
  /** Each beat's least width, then the measure's pads: what no squeeze may take away. */
  readonly least: ReadonlyArray<number>;
  /** What the rhythm asks for on top of the least width. */
  readonly slack: ReadonlyArray<number>;
}

const sum = (values: ReadonlyArray<number>) => values.reduce((a, b) => a + b, 0);
const naturalOf = (draft: Draft) => sum(draft.least) + sum(draft.slack);

export interface LayoutOptions {
  readonly size: number;
  readonly width: number;
  readonly strings: number;
  /** Room left of the staff for the tuning. */
  readonly gutter: number;
  readonly extentOf: (beat: Beat) => Extent;
  /** Pixels kept free under the bottom string of each line, before the rhythm. */
  readonly roomBelow?: number;
  /** Pixels kept free above the top string of each line, under the chord symbols. */
  readonly roomAbove?: number;
}

/** The space between two strings, in whole pixels so lines land on the pixel grid. */
export const gapOf = (size: number) => Math.max(4, Math.round(SPACING.string * size));

export const layoutOf = (score: Score, options: LayoutOptions): Layout => {
  const { size, width, strings, gutter, extentOf } = options;
  const left = Math.ceil(gutter);
  const room = width - left;
  // Room between marks, plus the pixel a barline takes and the half pixel x snaps by.
  const clear = Math.max(3, SPACING.clear * size) + 1.5;
  const pad = SPACING.pad * size;
  let clock = 0;

  const drafts = score.measures.map(({ beats, width: hint = 1 }, index): Draft => {
    const extents = beats.map(extentOf);
    const starts = beats.map((beat) => {
      const at = clock;
      clock += lengthOf(beat);

      return at;
    });
    // Beat i's cell runs from its x to the next beat's x: its own right reach and the next one's left reach.
    const least = beats.map(
      (_, i) =>
        (extents[i]?.right ?? 0) + clear + (i + 1 < beats.length ? (extents[i + 1]?.left ?? 0) : 0),
    );
    const slack = beats.map((beat, i) => {
      const rhythm = SPACING.unit * size * WEIGHT[beat.duration] * (1 + 0.25 * beat.dots);

      return Math.max(0, rhythm - (least[i] ?? 0));
    });
    const padLeft = Math.max(pad, (extents[0]?.left ?? 0) + clear);

    const final = index === score.measures.length - 1;
    const room = final ? least.map((w, i) => (i === least.length - 1 ? w + 6 : w)) : least;
    // A short measure keeps a minimum width, which no squeeze takes away.
    const short = Math.max(0, SPACING.measure * size - padLeft - sum(room) - sum(slack));
    const kept = room.map((w, i) => (i === room.length - 1 ? w + short : w));
    const cells = kept.map((w, i) => w + (slack[i] ?? 0));

    if (hint <= 1) {
      return { index, beats, starts, least: [padLeft, ...kept], slack: [0, ...slack] };
    }
    // A width hint makes the hinted share of the natural width the least width, spread over the beats by their cells,
    // so no squeeze takes it back.
    const target = hint * (padLeft + sum(cells)) - padLeft;
    const widened = cells.map((w) => (w * target) / sum(cells));

    return {
      index,
      beats,
      starts,
      least: [padLeft, ...widened],
      slack: [0, ...slack.map(() => 0)],
    };
  });

  const lines: Array<Array<Draft>> = [];

  for (const draft of drafts) {
    const line = lines.at(-1);

    if (line && sum(line.map(naturalOf)) + naturalOf(draft) <= room) {
      line.push(draft);
    } else {
      lines.push([draft]);
    }
  }

  const gap = gapOf(size);
  const staff = (strings - 1) * gap;
  let widest = width;
  let y = 0;

  const systems = lines.map((line, row): System => {
    const least = sum(line.map((draft) => sum(draft.least)));
    const natural = sum(line.map(naturalOf));
    const last = row === lines.length - 1;
    // Stretch everything to fill the line, or give back slack until it fits; never squeeze below the least.
    const grow = natural >= room ? 1 : last && natural < 0.75 * room ? 1 : room / natural;
    const keep = natural <= room ? 1 : Math.max(0, (room - least) / (natural - least));
    let x = left;

    const measures = line.map(({ index, beats, starts, least, slack }): PlacedMeasure => {
      const start = x;
      let at = x + (least[0] ?? 0) * grow;

      const placed = beats.map((beat, i): PlacedBeat => {
        const w = ((least[i + 1] ?? 0) + (slack[i + 1] ?? 0) * keep) * grow;
        const b = { beat, x: Math.round(at), width: w, start: starts[i] ?? 0 };
        at += w;

        return b;
      });
      x = Math.round(at);

      return { index, left: start, right: x, beats: placed };
    });
    widest = Math.max(widest, x + 3);

    const beats = line.flatMap(({ beats }) => beats);
    const bends = Math.max(
      0,
      ...beats.map(
        (beat) => new Set(beat.notes.flatMap((n) => (n.bend === undefined ? [] : [n.bend]))).size,
      ),
    );
    const vibrato = beats.some((beat) => beat.notes.some((n) => n.vibrato));
    let floor = (SPACING.floor + SPACING.number) * size;
    const number = SPACING.floor * size;
    // A vibrato glyph is about 0.36 size tall around its lane; a bend arrowhead hangs 3.5px below its tip.
    const vibratoAt = vibrato ? floor + 0.15 * size + 3 : undefined;
    floor += vibrato ? 0.3 * size + 6 : 0;
    const harmonic = beats.some((beat) => beat.notes.some((n) => n.harmonic));
    const harmonicAt = harmonic ? floor + 2 : undefined;
    floor += harmonic ? 0.55 * size + 6 : 0;
    const bendAt = bends > 0 ? floor + 0.1 * size + 4 : undefined;
    floor += bends > 0 ? SPACING.bend * size + 4 : 0;
    const named = beats.some((beat) => beat.chord !== undefined && beat.chord !== "-");
    const chordAt = named ? floor + 0.5 * size + 1 : undefined;
    floor += named ? SPACING.chord * size : 0;
    floor += options.roomAbove ?? 0;
    const band = y;
    const top = Math.round(y + floor + SPACING.above * size);
    y =
      top + staff + Math.round((SPACING.below + SPACING.between) * size) + (options.roomBelow ?? 0);

    return {
      band,
      top,
      lanes: {
        number,
        ...(vibratoAt !== undefined && { vibrato: vibratoAt }),
        ...(harmonicAt !== undefined && { harmonic: harmonicAt }),
        ...(bendAt !== undefined && { bend: bendAt }),
        ...(chordAt !== undefined && { chord: chordAt }),
      },
      measures,
    };
  });

  return {
    systems,
    width: widest,
    staff,
    gap,
    left,
    height: y - Math.round(SPACING.between * size),
  };
};
