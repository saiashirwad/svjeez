import type { Highlighter } from "../src/registry.ts";

const highlighter: Highlighter = {
  id: "positions",
  title: "Positions",
  description: "Brackets over the staff for each hand position, as the study view finds them.",
  notes: () => undefined,
  overlay: "positions",
};

export default highlighter;
