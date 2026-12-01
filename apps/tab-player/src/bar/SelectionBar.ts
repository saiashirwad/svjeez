import type { Html } from "@effect/ui/html";
import type { BeatRange, Timeline } from "@svjeez/tab";
import { TabPlayerMessage } from "../app/state.ts";
import { IconButton } from "../ui/IconButton.ts";

type H = Html.H<TabPlayerMessage>;

/** "m. 3", or "m. 3–5" across measures. */
export const measuresOf = (timeline: Timeline, { from, to }: BeatRange) => {
  const a = (timeline.beats[from]?.measure ?? 0) + 1;
  const b = (timeline.beats[to]?.measure ?? 0) + 1;

  return a === b ? `m. ${a}` : `m. ${a}–${b}`;
};

/** What can be done with the selected beats. */
export const SelectionBar = (
  h: H,
  options: {
    readonly timeline: Timeline;
    readonly range: BeatRange;
  },
) =>
  h.div
    .class("group", "sel")
    .attrs({ role: "group", "aria-label": "Selection" })
    .children(
      h.b.children(measuresOf(options.timeline, options.range)),
      IconButton(h, {
        label: "Loop the selection (L)",
        icon: "repeat",
        onClick: TabPlayerMessage.ClickedLoopSelection(),
      }),
      IconButton(h, {
        label: "Play from the selection",
        icon: "play",
        onClick: TabPlayerMessage.ClickedPlaySelection(),
      }),
      IconButton(h, {
        label: "Copy as tab text",
        icon: "copy",
        onClick: TabPlayerMessage.ClickedCopySelection(),
      }),
      IconButton(h, {
        label: "Clear selection (Esc)",
        icon: "x",
        onClick: TabPlayerMessage.ClickedClearSelection(),
      }),
    );
