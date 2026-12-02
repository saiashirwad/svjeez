import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import { bindings } from "../stage/bindings.ts";
import { IconButton } from "../ui/IconButton.ts";

type H = Html.H<TabPlayerMessage>;

/** The passage: what is selected, and what can be done with it. Drills are the row under it in the Practice tab. */
export const SelectionBar = (
  h: H,
  options: {
    /** "m. 3–5". */
    readonly label: string;
    /** How many takes the passage has. */
    readonly takes: number;
  },
) =>
  h.div
    .class("group", "sel")
    .attrs({ role: "group", "aria-label": "Passage" })
    .children(
      h.b.children(options.label),
      IconButton(h, {
        label: `Loop the passage (${bindings.hints.loopSelection})`,
        icon: "repeat",
        onClick: TabPlayerMessage.ClickedLoopSelection(),
      }),
      IconButton(h, {
        label: "Play from the passage",
        icon: "play",
        onClick: TabPlayerMessage.ClickedPlaySelection(),
      }),
      options.takes > 0 &&
        h.button
          .class("vbtn")
          .attrs({ type: "button", title: "Audition the takes for this passage (← →)" })
          .on("click", TabPlayerMessage.ClickedTake({ take: null }))
          .children("Takes", h.span.class("count").children(String(options.takes))),
      IconButton(h, {
        label: `Ask an agent about it (${bindings.hints.ask})`,
        icon: "sparkle",
        onClick: TabPlayerMessage.ClickedAsk(),
      }),
      IconButton(h, {
        label: "Edit as text",
        icon: "pencil",
        onClick: TabPlayerMessage.RequestedOpenTextPopover(),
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
