import { SceneError } from "svjeez/render";
import { harmonyAt } from "./format.ts";
import type { Harmony } from "./format.ts";
import { parse } from "./parse.ts";
import { tuningPitches } from "./theory.ts";
import type { Pitch } from "./theory.ts";
import type { BeatRange } from "./timeline.ts";
import type { Beat, Measure, Score } from "./types.ts";

/** Everything a tool sees: the whole score, the range it acts on, and that range's beats. */
export interface ToolInput {
  readonly score: Score;
  readonly range: BeatRange;
  /** The beats of `range`, in order. */
  readonly beats: ReadonlyArray<Beat>;
  /** The tuning's names, highest string first. */
  readonly tuning: ReadonlyArray<string>;
  /** Open-string pitches, highest string first. */
  readonly open: ReadonlyArray<Pitch>;
}

/**
 * What a tool gives back: new beats for the range, tab text for the range (as `format(select(...))` writes it), or a
 * whole new score with the range to select afterwards.
 */
export type ToolOutput =
  | ReadonlyArray<Beat>
  | string
  | { readonly score: Score; readonly range?: BeatRange };

/**
 * A change to a stretch of tab: transpose it, invert its chords, finger it again. Tools are plain values, so an app can
 * keep a registry of them and an agent can write new ones.
 */
export interface TabTool {
  /** A stable name, such as "invert-up". */
  readonly id: string;
  readonly title: string;
  /** What it does, for a menu or for an agent choosing between tools. */
  readonly description?: string;
  readonly run: (input: ToolInput) => ToolOutput;
}

/** A score after an edit, and the range that now holds what the edit wrote. */
export interface Edited {
  readonly score: Score;
  readonly range: BeatRange;
}

/** Every beat with the measure it sits in, numbered across the whole score. */
const flatten = (score: Score) =>
  score.measures.flatMap(({ beats }, measure) => beats.map((beat) => ({ beat, measure })));

const checkRange = (score: Score, { from, to }: BeatRange) => {
  const count = score.measures.reduce((sum, m) => sum + m.beats.length, 0);

  if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to >= from && to < count)) {
    throw new SceneError(
      `The range ${from} to ${to} is not inside the score's ${count} beats.`,
      "Give beat numbers from 0, as the timeline counts them, with from no later than to.",
    );
  }
};

/** The beats of a range. */
export const beatsIn = (score: Score, range: BeatRange): ReadonlyArray<Beat> =>
  flatten(score)
    .slice(range.from, range.to + 1)
    .map(({ beat }) => beat);

/**
 * Puts new beats where a range was. Each measure keeps its own beats: when the measures the range touches each get a
 * group of beats (`groups`), measure i's selected beats become group i; otherwise everything lands in the range's first
 * measure. Measures left with no beats are removed.
 */
const splice = (score: Score, range: BeatRange, groups: ReadonlyArray<Measure>): Edited => {
  checkRange(score, range);
  const flat = flatten(score);
  const touched = [...new Set(flat.slice(range.from, range.to + 1).map(({ measure }) => measure))];
  const perMeasure =
    groups.length === touched.length ? groups : [{ beats: groups.flatMap((group) => group.beats) }];
  const placed = new Map(perMeasure.map((group, i) => [touched[i], group]));
  let index = 0;

  const measures = score.measures.flatMap((measure, m): ReadonlyArray<Measure> => {
    const { beats } = measure;
    const group = placed.get(m);
    const width = group?.width ?? measure.width;
    const kept: Array<Beat> = [];
    let wrote = false;

    for (const beat of beats) {
      const inside = index >= range.from && index <= range.to;
      index++;

      if (!inside) {
        kept.push(beat);
      } else if (!wrote) {
        kept.push(...(group?.beats ?? []));
        wrote = true;
      }
    }

    return kept.length > 0 ? [{ beats: kept, ...(width !== undefined && { width }) }] : [];
  });
  const written = perMeasure.reduce((sum, group) => sum + group.beats.length, 0);

  return {
    score: keepHarmony({ measures }, range.from + written, harmonyAt(score, range.to + 1)),
    range: { from: range.from, to: Math.max(range.from, range.from + written - 1) },
  };
};

/**
 * The score with the beat at `index` marked so the chord and key in effect there are `was` again: an edit can change
 * the harmony inside its range, never after it.
 */
const keepHarmony = (score: Score, index: number, was: Harmony): Score => {
  const now = harmonyAt(score, index);
  let at = 0;

  if (now.chord === was.chord && now.key === was.key) {
    return score;
  }

  return {
    measures: score.measures.map((measure) => ({
      ...measure,
      beats: measure.beats.map((beat) => {
        if (at++ !== index) {
          return beat;
        }

        return {
          ...beat,
          ...(beat.chord === undefined && now.chord !== was.chord && { chord: was.chord ?? "-" }),
          ...(beat.key === undefined &&
            now.key !== was.key &&
            was.key !== undefined && { key: was.key }),
        };
      }),
    })),
  };
};

/**
 * Replaces a range's beats. The same number of beats replaces them one for one, in their measures; any other number
 * lands in the range's first measure.
 */
export const replaceBeats = (
  score: Score,
  range: BeatRange,
  beats: ReadonlyArray<Beat>,
): Edited => {
  checkRange(score, range);
  const old = flatten(score).slice(range.from, range.to + 1);

  if (beats.length !== old.length) {
    return splice(score, range, [{ beats }]);
  }
  const groups: Array<Array<Beat>> = [];
  let last: number | undefined;

  for (const [i, { measure }] of old.entries()) {
    if (measure !== last) {
      groups.push([]);
      last = measure;
    }
    const beat = beats[i];

    if (beat) {
      groups.at(-1)?.push(beat);
    }
  }

  return splice(
    score,
    range,
    groups.map((group) => ({ beats: group })),
  );
};

/**
 * Replaces a range with tab text, as an agent writes it back. Text with one measure per measure the range touches
 * (`|` between them, as `format(select(score, range))` gives) keeps each measure's beats in that measure.
 */
export const replaceText = (score: Score, range: BeatRange, text: string): Edited => {
  const context = harmonyAt(score, range.from);
  const groups = parse(text).measures.map((measure, m) =>
    m === 0
      ? {
          ...measure,
          beats: measure.beats.map((beat, i): Beat => {
            if (i > 0) {
              return beat;
            }
            // Text from `select()` opens by restating the harmony it starts in; writing it back shouldn't mark it again.
            const { chord, key, ...bare } = beat;

            return {
              ...bare,
              ...(chord !== undefined && chord !== context.chord && { chord }),
              ...(key !== undefined && key !== context.key && { key }),
            };
          }),
        }
      : measure,
  );

  return splice(score, range, groups);
};

/** Runs a tool on a range and puts what it gives back in place. */
export const applyTool = (
  score: Score,
  range: BeatRange,
  tuning: ReadonlyArray<string>,
  tool: TabTool,
): Edited => {
  checkRange(score, range);
  let output: ToolOutput;

  try {
    output = tool.run({
      score,
      range,
      beats: beatsIn(score, range),
      tuning,
      open: tuningPitches(tuning),
    });
  } catch (error) {
    // A tool that throws anything but a SceneError has a bug: that fails as a SceneError naming it.
    if (error instanceof SceneError) {
      throw error;
    }
    throw new SceneError(`The tool "${tool.title}" failed.`, undefined, {}, { cause: error });
  }

  if (typeof output === "string") {
    return replaceText(score, range, output);
  }
  if ("score" in output) {
    return { score: output.score, range: output.range ?? range };
  }

  return replaceBeats(score, range, output);
};
