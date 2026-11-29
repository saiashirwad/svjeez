import { byDegree } from "@svjeez/tab";
import { theme } from "../src/theme.ts";
import type { Highlighter } from "../src/registry.ts";

const highlighter: Highlighter = {
  id: "roots",
  title: "Roots",
  notes: byDegree({ R: { mark: theme.orange } }),
};

export default highlighter;
