import { ease, group, morph, run, stack, text } from "svjeez";
import type { Span } from "svjeez";
import { mono, theme } from "./ink";
import type { Stage } from "./pipeline";
import { direct, stages } from "./release";

const type = { font: "mono", size: 31, fill: theme.type };
const indent = mono.measure("  ", type.size);

/** Key the stops themselves so production moves aside as the agent inserts approval. */
const listing = (stops: ReadonlyArray<Stage>) =>
  group([
    text({ ...type, key: "declaration" }, [run({ fill: theme.muted }, "const "), "stages = ["]),
    stack(
      { key: "stops", at: [indent, 44], direction: "row", gap: indent / 2 },
      stops.map((stop, index) =>
        text({ ...type, key: stop, fill: stop === "approval" ? theme.signal : theme.type }, [
          `"${stop}"`,
          index < stops.length - 1 && run({ fill: theme.muted }, ","),
        ]),
      ),
    ),
    text(
      { ...type, key: "end", at: [0, 88], anchor: "top-left", fill: theme.muted },
      "] as const;",
    ),
  ]);

export const edit = (when: Span) =>
  morph(listing(direct), listing(stages), when, { curve: ease.inOut, enter: { opacity: 0 } });
