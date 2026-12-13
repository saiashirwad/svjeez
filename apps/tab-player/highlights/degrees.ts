import { labels } from "@svjeez/tab";
import { degreeLabel } from "../src/study/harmony.ts";
import type { Highlighter } from "../src/registry.ts";

const highlighter: Highlighter = {
  id: "degrees",
  title: "Degrees",
  description: "Each note's degree over its chord, as the study view names it.",
  notes: labels(({ pitch, chord }) =>
    pitch !== undefined && chord ? degreeLabel(pitch, chord) : undefined,
  ),
};

export default highlighter;
