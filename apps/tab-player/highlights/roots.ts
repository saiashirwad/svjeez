import { byDegree } from "@svjeez/tab";
import { theme } from "../theme.ts";
import type { Highlighter } from "../registry.ts";

const highlighter: Highlighter = {
  id: "roots",
  title: "Roots",
  notes: byDegree({ R: { mark: theme.orange } }),
};

export default highlighter;
