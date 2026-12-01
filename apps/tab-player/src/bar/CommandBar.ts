import type { Html } from "@effect/ui/html";
import type { BeatRange, Timeline } from "@svjeez/tab";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { FocusField } from "../ui/IconButton.ts";
import { measuresOf } from "./SelectionBar.ts";

type H = Html.H<TabPlayerMessage>;

/** The Cmd-K input: one line that goes to the agent, about the selection when there is one. */
export const CommandBar = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly timeline: Timeline | undefined;
    readonly range: BeatRange | null;
  },
) =>
  options.model.asking &&
  h.div
    .class("panel", "cmdk")
    .attrs({ role: "dialog", "aria-label": "Ask the agent" })
    .children(
      h.input
        .class("cmdk-input")
        .attrs({
          "aria-label": "Ask the agent",
          placeholder:
            options.timeline && options.range
              ? `Ask about ${measuresOf(options.timeline, options.range)}…`
              : "Message the agent…",
        })
        .value(options.model.askText)
        .on("input", ({ value }) => TabPlayerMessage.UpdatedAskText({ text: value }))
        .on("keydown", ({ key }) =>
          key === "Enter" || key === "Escape" ? TabPlayerMessage.PressedAskKey({ key }) : undefined,
        )
        .on("blur", TabPlayerMessage.BlurredAskField())
        .onMount(FocusField()),
    );
