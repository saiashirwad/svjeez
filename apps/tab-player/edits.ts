import { applyTool, format, parse, replaceText, select } from "@svjeez/tab";
import type { BeatRange, Score, TabTool } from "@svjeez/tab";
import type { Layer } from "./layers.ts";

/** What an edit gives back: the new score as tab text, and the beats to select afterwards. */
export interface Edit {
  readonly score: string;
  readonly range: BeatRange;
}

export const beatCount = (score: Score) =>
  score.measures.reduce((sum, measure) => sum + measure.beats.length, 0);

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
export const rangeOfMeasures = (score: Score, a: number, b: number): BeatRange => {
  const total = score.measures.length;
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)];

  if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || hi > total) {
    throw new Error(`Measures ${a} to ${b} are not inside the score's ${total} measures.`);
  }
  const before = (m: number) =>
    score.measures.slice(0, m).reduce((sum, measure) => sum + measure.beats.length, 0);

  return { from: before(lo - 1), to: before(hi) - 1 };
};

export const checkRange = (score: Score, range: BeatRange) => {
  const count = beatCount(score);

  if (!(Number.isInteger(range.from) && Number.isInteger(range.to))) {
    throw new Error("A selection is two beat numbers.");
  }
  if (range.from < 0 || range.to < range.from || range.to >= count) {
    throw new Error(
      `Beats ${range.from} to ${range.to} are not inside the score's ${count} beats.`,
    );
  }
};

/** Runs a tool on the selected beats of a score in text form. Throws a readable error for a bad score or tool. */
export const runTool = (
  text: string,
  range: BeatRange,
  tuning: ReadonlyArray<string>,
  tool: TabTool,
): Edit => {
  const edited = applyTool(parse(text), range, tuning, tool);

  return { score: format(edited.score), range: edited.range };
};

/** Puts tab text where the selection was. */
export const replaceSelection = (text: string, range: BeatRange, replacement: string): Edit => {
  const edited = replaceText(parse(text), range, replacement);

  return { score: format(edited.score), range: edited.range };
};

/** What an agent is told about the page. */
export interface Snapshot {
  readonly score: string;
  readonly tuning: ReadonlyArray<string>;
  readonly selection: BeatRange | null;
  readonly selectionText: string | null;
  readonly selectionMeasures: readonly [number, number] | null;
  readonly measures: number;
  readonly bpm: number;
}

export const snapshotOf = (
  score: string,
  tuning: ReadonlyArray<string>,
  selection: BeatRange | undefined,
  bpm: number,
): Snapshot => {
  let parsed: Score | undefined;

  try {
    parsed = parse(score);
  } catch {
    parsed = undefined;
  }
  const valid = parsed && selection && selection.to < beatCount(parsed) ? selection : undefined;

  return {
    score,
    tuning,
    selection: valid ?? null,
    selectionText: parsed && valid ? format(select(parsed, valid)) : null,
    selectionMeasures: parsed && valid ? measuresOfRange(parsed, valid) : null,
    measures: parsed?.measures.length ?? 0,
    bpm,
  };
};

/** The layers as an agent reads them: numbered from 1, with the measures each covers. */
export const describeLayers = (
  text: string,
  layers: ReadonlyArray<Layer>,
  titleOf: (id: string) => string | undefined,
) => {
  let parsed: Score | undefined;

  try {
    parsed = parse(text);
  } catch {
    parsed = undefined;
  }

  return layers.map(({ id, range }, i) => ({
    index: i + 1,
    id,
    title: titleOf(id) ?? id,
    range,
    measures: range === "all" || !parsed ? null : measuresOfRange(parsed, range),
  }));
};
