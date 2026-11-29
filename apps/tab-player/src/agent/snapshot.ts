import { format, parse, select } from "@svjeez/tab";
import { Option } from "effect";
import type { TabPlayerModel } from "../app/state.ts";
import { beatCount, measuresOfRange } from "../doc/edits.ts";
import { BASE_BPM, words } from "../doc/score.ts";
import { highlighterOf, highlighters, tools } from "../registry.ts";
import type { Snapshot } from "./protocol.ts";

const parsed = Option.liftThrowable(parse);

/** What an agent is told about the page. A score mid-edit that doesn't parse still shows, with no selection. */
export const snapshot = ({ doc, tuning, rate }: TabPlayerModel): Snapshot => {
  const score = Option.getOrUndefined(parsed(doc.score));
  const selection =
    score && doc.selected && doc.selected.to < beatCount(score) ? doc.selected : undefined;

  return {
    score: doc.score,
    tuning: words(tuning),
    selection: selection ?? null,
    selectionText: score && selection ? format(select(score, selection)) : null,
    selectionMeasures: score && selection ? measuresOfRange(score, selection) : null,
    measures: score?.measures.length ?? 0,
    bpm: Math.round(BASE_BPM * rate),
    tools: tools.map(({ id, title, description }) => ({
      id,
      title,
      description: description ?? null,
    })),
    highlighters: highlighters.map(({ id, title }) => ({ id, title })),
    highlights: doc.layers.map(({ id, range }, i) => ({
      index: i + 1,
      id,
      title: highlighterOf(id)?.title ?? id,
      range,
      measures: range === "all" || !score ? null : measuresOfRange(score, range),
    })),
  };
};
