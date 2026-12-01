import { format, nameOf, parse, select, tuningPitches } from "@svjeez/tab";
import { Option, Result } from "effect";
import { fromTab } from "../doc/errors.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { measuresOfRange } from "../doc/edits.ts";
import { BASE_BPM, words } from "../doc/score.ts";
import { highlighters, tools } from "../registry.ts";
import type { Snapshot } from "./protocol.ts";

/** What an agent is told about the page. A score mid-edit that doesn't parse still shows, with no selection. */
export const snapshot = ({ doc, tuning, rate }: TabPlayerModel): Snapshot => {
  const score = Option.getOrUndefined(Result.getSuccess(fromTab(() => parse(doc.score))));
  const selection =
    score &&
    doc.selected &&
    doc.selected.to < score.measures.reduce((sum, measure) => sum + measure.beats.length, 0)
      ? doc.selected
      : undefined;

  const names = words(tuning);
  // A tuning mid-edit that isn't note names yet has no pitches to show.
  const pitches = Result.getOrElse(
    fromTab(() => tuningPitches(names)),
    () => [],
  );

  return {
    score: doc.score,
    tuning: names,
    open: pitches.map((pitch, i) => nameOf(pitch, { flats: /^[A-Ga-g]b/.test(names[i] ?? "") })),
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
      title: highlighters.find((h) => h.id === id)?.title ?? id,
      range,
      measures: range === "all" || !score ? null : measuresOfRange(score, range),
    })),
  };
};
