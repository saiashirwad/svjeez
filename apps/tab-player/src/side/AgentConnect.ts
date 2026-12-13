import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import { Schema } from "effect";
import { Icon } from "../ui/icons.ts";
import { CONNECT_AGENT } from "./Agent.ts";

export const AgentConnectMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  ClickedCopy: {},
});

export const AgentConnectEvents = UiSchema.TaggedEnum({
  Copied: {},
});

/** Floating bottom-right agent connect popup showing connection status and the CLI command. */
export const AgentConnect = Html.component({
  name: "AgentConnect",
  props: Schema.Struct({ agents: Schema.Array(Schema.String) }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: AgentConnectMessage,
  events: AgentConnectEvents,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
    ClickedCopy: ($) => $.emit(AgentConnectEvents.Copied()),
  },
  view: (h, model) => {
    const connected = h.props.agents.length > 0;

    return Popover(h, {
      props: { open: model.open, side: "top", align: "end", sideOffset: 8 },
      onEmit: {
        RequestedOpen: () => AgentConnectMessage.RequestedOpen(),
        RequestedClose: () => AgentConnectMessage.RequestedClose(),
        Settled: () => undefined,
      },
      view: (popover) =>
        h.div.class("popover").children(
          popover
            .trigger({
              element: h.button.class("agent-fab").attrs({
                type: "button",
                title: connected
                  ? `Agent connected: ${h.props.agents.join(", ")}`
                  : "Connect agent",
                "aria-label": "Connect agent",
                "aria-expanded": String(popover.open),
              }),
            })
            .children(h.i.class("dot", connected && "on"), Icon(h, "sparkle")),
          popover
            .portal(h.dialog.class("portal"))
            ?.children(
              popover
                .positioner(h.div.class("positioner"))
                .children(
                  popover
                    .popup(h.div.class("panel", "agent-connect-pop"))
                    .children(
                      h.div
                        .class("side-row")
                        .children(
                          h.i.class("dot", connected && "on"),
                          h.span.children(
                            connected
                              ? `Connected · ${h.props.agents.join(", ")}`
                              : "No agent connected",
                          ),
                        ),
                      h.pre.class("connect").children(h.code.children(CONNECT_AGENT)),
                      h.button
                        .class("btn")
                        .attrs({ type: "button" })
                        .on("click", AgentConnectMessage.ClickedCopy())
                        .children(Icon(h, "copy"), "Copy command"),
                    ),
                ),
            ),
        ),
    });
  },
});
