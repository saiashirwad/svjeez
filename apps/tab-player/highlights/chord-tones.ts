import { byDegree } from "@svjeez/tab";
import { theme } from "../src/theme.ts";
import type { Highlighter } from "../src/registry.ts";

const highlighter: Highlighter = {
  id: "chord-tones",
  title: "Chord tones",
  notes: byDegree({
    R: { mark: theme.orange },
    "3": { mark: theme.blue },
    b3: { mark: theme.blue },
    "5": { mark: theme.green },
    "7": { mark: theme.magenta },
    b7: { mark: theme.magenta },
  }),
};

export default highlighter;
