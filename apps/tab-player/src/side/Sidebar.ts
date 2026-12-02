import { Component, Mount } from "@effect/ui";
import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { SIDEBAR_WIDTH, TabPlayerMessage } from "../app/state.ts";
import type { SideTab, TabPlayerModel } from "../app/state.ts";
import { IconButton } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { TrackPointer } from "../ui/pointer.ts";
import { stepOf } from "../ui/keys.ts";
import type { IconName } from "../ui/icons.ts";

type H = Html.H<TabPlayerMessage>;

/** What an element takes as a child: text, elements, falsy nothing, and lists of them. */
type Child<R = never> = View.Input<TabPlayerMessage, R>;

/** The tabs in order: what the rail and the header show for each. */
const TABS: ReadonlyArray<{
  readonly tab: SideTab;
  readonly label: string;
  readonly icon: IconName;
}> = [
  { tab: "harmony", label: "Harmony", icon: "harmony" },
  { tab: "practice", label: "Practice", icon: "practice" },
  { tab: "agent", label: "Agent", icon: "sparkle" },
];

/**
 * The sidebar beside the score, docked on the right: the piece's title and library, a tab for what is under the playhead,
 * one for practice and one for the agent. Folded, it is a rail of icons that open it on their tab. Only the tab on
 * view builds its content.
 */
export const Sidebar = <const Body extends Child<unknown>, const Toggle extends Child<unknown>>(
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly title: string;
    /** The library's toggle and the piece's menu, which the product fills. */
    readonly lead: Child;
    readonly tail: Child;
    /** The content of the tab on view. */
    readonly body: Body;
    /** The page's sync status, which shows when it is offline. */
    readonly status: Child;
    /** The fretboard's toggle, a page-wide view whose key (N) must work whether the sidebar is open or not. */
    readonly fretboard: Toggle;
    /** Why the last drawing failed, if it did. */
    readonly problem: string | undefined;
  },
) => {
  const { model, title, lead, tail, body, status, fretboard, problem } = options;
  const { open, tab } = model.side;

  return open
    ? [
        h.div.class("side-scrim").on("click", TabPlayerMessage.ClickedCollapseSide()),
        h.aside
          .class("side", "open")
          .attrs({ "aria-label": "Sidebar" })
          .children(
            // Its left edge is a grip: dragged, or moved by the arrow keys, it sets the width; a double click resets it.
            h.div
              .class("side-grip")
              .attrs({
                role: "separator",
                "aria-orientation": "vertical",
                "aria-label": "Resize the sidebar",
                "aria-valuemin": String(SIDEBAR_WIDTH.min),
                "aria-valuemax": String(SIDEBAR_WIDTH.max),
                "aria-valuenow": String(model.side.width),
                tabindex: "0",
                title: "Drag to resize, double click to reset",
              })
              .on("dblclick", TabPlayerMessage.DraggedSideEdge({ width: SIDEBAR_WIDTH.initial }))
              .on(
                "keydown",
                ({ key, shift }) =>
                  // The sidebar is on the right: Left widens it.
                  stepOf(key) === 0
                    ? undefined
                    : TabPlayerMessage.DraggedSideEdge({
                        width: model.side.width - stepOf(key) * (shift ? 64 : 16),
                      }),
                { preventDefault: true },
              )
              .onMount(
                TrackPointer().pipe(
                  Mount.map((fact) =>
                    fact._tag === "Pressed" || (fact._tag === "Moved" && fact.held)
                      ? TabPlayerMessage.DraggedSideEdge({
                          width: document.documentElement.clientWidth - fact.x,
                        })
                      : Component.noop,
                  ),
                ),
              ),
            h.header.class("side-head").children(
              lead,
              h.h2.attrs({ title }).children(title),
              status,
              fretboard,
              tail,
              IconButton(h, {
                label: "Fold the sidebar",
                icon: "next",
                onClick: TabPlayerMessage.ClickedCollapseSide(),
              }),
            ),
            h.div
              .class("side-tabs")
              .attrs({ role: "tablist" })
              .children(
                TABS.map((each) =>
                  h.button
                    .key(each.tab)
                    .class("side-tab")
                    .attrs({
                      type: "button",
                      role: "tab",
                      "aria-selected": String(each.tab === tab),
                    })
                    .on("click", TabPlayerMessage.ClickedSideTab({ tab: each.tab }))
                    .children(each.label),
                ),
              ),
            problem !== undefined &&
              h.p.class("side-alert").attrs({ role: "alert", title: problem }).children(problem),
            h.div.class("side-body").attrs({ role: "tabpanel", "aria-label": tab }).children(body),
          ),
      ]
    : h.aside
        .class("side", "rail")
        .attrs({ "aria-label": "Sidebar" })
        .children(
          lead,
          TABS.map((each) =>
            h.button
              .key(each.tab)
              .class("ib")
              .attrs({ type: "button", title: each.label, "aria-label": each.label })
              .on("click", TabPlayerMessage.ClickedSideTab({ tab: each.tab }))
              .children(
                Icon(h, each.icon),
                each.tab === "agent" && h.i.class("dot", model.agents.length > 0 && "on"),
              ),
          ),
          h.span.class("grow"),
          status,
          fretboard,
        );
};
