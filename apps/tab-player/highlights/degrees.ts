import { labels } from "@svjeez/tab";
import type { Highlighter } from "../src/registry.ts";

const highlighter: Highlighter = {
  id: "degrees",
  title: "Degrees",
  notes: labels("degree"),
};

export default highlighter;
