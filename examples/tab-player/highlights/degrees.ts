import { labels } from "@svjeez/tab";
import type { Highlighter } from "../registry.ts";

const highlighter: Highlighter = {
  id: "degrees",
  title: "Degrees",
  notes: labels("degree"),
};

export default highlighter;
