import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { Ask, TabPlayerModel } from "../app/state.ts";
import { Icon } from "../ui/icons.ts";

type H = Html.H<TabPlayerMessage>;

const PROGRESS = {
  sending: "Sending…",
  waiting: "Waiting for an agent…",
  working: "Working…",
} as const;

/** What the agent said, or where its work stands. */
const replyOf = (ask: Ask) =>
  ask.status === "done" || ask.status === "failed"
    ? (ask.message ?? (ask.status === "done" ? "Done." : "The agent could not do it."))
    : PROGRESS[ask.status];

/**
 * What was sent to agents and what they said back, newest at the bottom, folded to its header with the fold button.
 * Nothing shows until something was sent.
 */
export const Thread = (h: H, model: TabPlayerModel) => {
  const last = model.asks.at(-1);

  return (
    last !== undefined &&
    h.section
      .class("panel", "thread")
      .attrs({ "aria-label": "Agent thread" })
      .children(
        h.button
          .class("thread-head")
          .attrs({
            type: "button",
            "aria-expanded": String(model.threadOpen),
            title: model.threadOpen ? "Fold the thread" : "Open the thread",
          })
          .on("click", TabPlayerMessage.ClickedThreadFold())
          .children(
            h.span.children("Agent"),
            h.span.class("muted").children(model.threadOpen ? "" : replyOf(last)),
            Icon(h, "chevronDown"),
          ),
        model.threadOpen &&
          h.div.class("thread-scroll").children(
            h.div.class("thread-list").children(
              model.asks.map((ask) =>
                h.div
                  .class("thread-ask")
                  .attr("data-status", ask.status)
                  .children(
                    h.p.class("you").children(ask.instruction),
                    h.p.class("agent", ask.status === "failed" && "failed").children(replyOf(ask)),
                  ),
              ),
            ),
          ),
      )
  );
};
