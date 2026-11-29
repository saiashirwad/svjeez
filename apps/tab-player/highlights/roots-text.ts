import { byDegree } from "@svjeez/tab";
import { theme } from "../src/theme.ts";
import type { Highlighter } from "../src/registry.ts";

const highlighter: Highlighter = {
  id: "roots-text",
  title: "Roots, text only",
  notes: byDegree({ R: { color: theme.orange } }),
};

export default highlighter;
