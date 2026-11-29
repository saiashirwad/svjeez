import { byDegree } from "@svjeez/tab";
import { theme } from "../../colors.ts";
import type { Highlighter } from "../registry.ts";

const highlighter: Highlighter = {
  id: "root-third",
  title: "Root & third",
  notes: byDegree({
    R: { mark: theme.orange },
    "3": { mark: theme.blue },
    b3: { mark: theme.blue },
  }),
};

export default highlighter;
