import type { Html } from "@effect/ui/html";
import type { BeatRange, Timeline } from "@svjeez/tab";
import { TabPlayerMessage } from "../app/state.ts";
import { setAt } from "../product/variations.ts";
import type { VariationSet } from "../product/variations.ts";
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
    /** The kept variations, to show how many the selected measures have. */
    readonly sets: ReadonlyArray<VariationSet>;
  },
) => {
  const kept =
    setAt(options.sets, [
      (options.timeline.beats[options.range.from]?.measure ?? 0) + 1,
      (options.timeline.beats[options.range.to]?.measure ?? 0) + 1,
    ])?.variations.length ?? 0;

  return h.div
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
      h.button
        .class("vbtn")
        .attrs({
          type: "button",
          title: "Variations: keep and audition other versions of these measures",
        })
        .on("click", TabPlayerMessage.Varied({ action: { _tag: "Open" } }))
        .children("Variations", kept > 0 && h.span.class("count").children(String(kept))),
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
};
