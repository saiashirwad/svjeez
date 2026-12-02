import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { FocusField } from "../ui/IconButton.ts";

type H = Html.H<TabPlayerMessage>;

/** The Cmd-K input: one line to the agents, about the passage when there is one (`label`). */
export const CommandBar = (h: H, model: TabPlayerModel, label: string | undefined) =>
  model.asking &&
  h.div
    .class("panel", "cmdk")
    .attrs({ role: "dialog", "aria-label": "Ask the agent" })
    .children(
      h.input
        .class("cmdk-input")
        .attrs({
          "aria-label": "Ask the agent",
          placeholder: label ? `Ask about ${label}…` : "Message the agent…",
        })
        .value(model.askText)
        .on("input", ({ value }) => TabPlayerMessage.UpdatedAskText({ text: value }))
        .on("keydown", ({ key }) =>
          key === "Enter" || key === "Escape" ? TabPlayerMessage.PressedAskKey({ key }) : undefined,
        )
        .on("blur", TabPlayerMessage.BlurredAskField())
        .onMount(FocusField()),
    );
