import { labels } from "@svjeez/tab";
import type { Highlighter } from "../src/registry.ts";

const highlighter: Highlighter = {
  id: "scale-degrees",
  title: "Scale degrees",
  notes: labels("scaleDegree"),
};

export default highlighter;
