import type { Html } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import type { LogEntry } from "../../model/log.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { bindings } from "../stage/bindings.ts";
import { ago } from "../ui/ago.ts";
import { Icon } from "../ui/icons.ts";

type H = Html.H<TabPlayerMessage>;

/** One row of the History panel: a group of log entries, as one gesture made them. */
export interface Step {
  readonly group: string;
  readonly label: string;
  readonly author: string;
  readonly at: number;
  /** The seq of its last entry: jumping to it brings the piece back to just after it. */
  readonly seq: number;
}

/** The log as steps, newest first: entries of one group together. */
export const stepsOf = (log: ReadonlyArray<LogEntry>): ReadonlyArray<Step> => {
  const steps = new Map<string, Step>();

  for (const entry of log) {
    steps.set(entry.group, {
      group: entry.group,
      label: entry.label,
      author: entry.author,
      at: entry.at,
      seq: entry.seq,
    });
  }
  return [...steps.values()].toSorted((a, b) => b.seq - a.seq);
};

/**
 * The piece's history, read from its log: every gesture, who made it and when. Clicking one brings the piece back to
 * just after it, as a new step that undo takes back.
 */
export const History = (h: H, model: TabPlayerModel) => {
  const steps = stepsOf(model.log);

  return Popover(h, {
    key: "history",
    props: { open: model.popup === "history", side: "left", align: "start", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenHistory(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseHistory(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({
            element: h.button.class("row").attrs({
              type: "button",
              "aria-label": "History",
              "aria-expanded": String(popover.open),
            }),
          })
          .children(Icon(h, "history"), "History", h.kbd.children(bindings.hints.history)),
        popover.portal(h.dialog.class("portal"))?.children(
          popover.positioner(h.div.class("positioner")).children(
            popover.popup(h.div.class("panel").attr("style", "width: 380px")).children(
              h.b.children("History"),
              steps.length === 0 && h.p.class("muted", "note").children("No edits yet."),
              h.div.class("versions").children(
                steps.map((step, index) =>
                  h.button
                    .key(step.group)
                    .class("version", index === 0 && "on")
                    .attrs({
                      type: "button",
                      title: index === 0 ? "The piece now" : "Go back to just after this",
                    })
                    .on("click", TabPlayerMessage.ClickedLogEntry({ seq: step.seq }))
                    .children(
                      h.span.class("mono", "muted").children(`#${step.seq}`),
                      h.span.children(step.label),
                      h.span
                        .class("muted")
                        .children(
                          `${step.author === "you" ? "You" : step.author} · ${ago(step.at)}`,
                        ),
                    ),
                ),
              ),
              h.p.class("muted", "note").children("Going back is an edit too: undo takes it back."),
            ),
          ),
        ),
      ),
  });
};
