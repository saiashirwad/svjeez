import { labels } from "@svjeez/tab";
import type { Highlighter } from "../src/registry.ts";

const highlighter: Highlighter = {
  id: "note-names",
  title: "Note names",
  notes: labels("name"),
};

export default highlighter;
