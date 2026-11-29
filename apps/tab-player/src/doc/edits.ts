import { applyTool, format, parse, replaceText } from "@svjeez/tab";
import { Result } from "effect";
import type { SceneError } from "svjeez/render";
import { EditRefused, fromTab } from "./errors.ts";
import type { BeatRange, Score, TabTool } from "@svjeez/tab";

/** What an edit gives back: the new score as tab text, and the beats to select afterwards. */
export interface Edit {
  readonly score: string;
  readonly range: BeatRange;
}

/** The first and last measure a range touches, counted from 1. */
export const measuresOfRange = (score: Score, { from, to }: BeatRange): [number, number] => {
  let index = 0;
  let first = 1;
  let last = 1;

  for (const [m, measure] of score.measures.entries()) {
    for (const _ of measure.beats) {
      if (index === from) {
        first = m + 1;
      }
      if (index === to) {
        last = m + 1;
      }
      index++;
    }
  }

  return [first, last];
};

/** The beats of measures `a` to `b`, counted from 1. */
export const rangeOfMeasures = (
  score: Score,
  a: number,
  b: number,
): Result.Result<BeatRange, EditRefused> => {
  const total = score.measures.length;
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)];

  if (lo < 1 || hi > total) {
    return Result.fail(
      new EditRefused({
        message: `Measures ${a} to ${b} are not inside the score's ${total} measures.`,
      }),
    );
  }
  const before = (m: number) =>
    score.measures.slice(0, m).reduce((sum, measure) => sum + measure.beats.length, 0);

  return Result.succeed({ from: before(lo - 1), to: before(hi) - 1 });
};

/** The range, when its beats are inside the score. */
export const inside = (score: Score, range: BeatRange): Result.Result<BeatRange, EditRefused> => {
  const count = score.measures.reduce((sum, measure) => sum + measure.beats.length, 0);

  return range.from < 0 || range.to < range.from || range.to >= count
    ? Result.fail(
        new EditRefused({
          message: `Beats ${range.from} to ${range.to} are not inside the score's ${count} beats.`,
        }),
      )
    : Result.succeed(range);
};

/** Runs a tool on the selected beats of a score in text form. */
export const runTool = (
  text: string,
  range: BeatRange,
  tuning: ReadonlyArray<string>,
  tool: TabTool,
): Result.Result<Edit, SceneError> =>
  fromTab(() => {
    const edited = applyTool(parse(text), range, tuning, tool);

    return { score: format(edited.score), range: edited.range };
  });

/** Puts tab text where the selection was. */
export const replaceSelection = (
  text: string,
  range: BeatRange,
  replacement: string,
): Result.Result<Edit, SceneError> =>
  fromTab(() => {
    const edited = replaceText(parse(text), range, replacement);

    return { score: format(edited.score), range: edited.range };
  });
