import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { Icon } from "../ui/icons.ts";

type H = Html.H<TabPlayerMessage>;

/** How to connect Claude Code to this server as the piece's agent. */
export const CONNECT_AGENT = `claude --mcp-config '{"mcpServers":{"tab":{"type":"http","url":"http://localhost:5300/mcp"}}}'`;

/**
 * With no agent connected: a pill at the bottom right that opens to how to connect one, the command and a button to
 * copy it, then anything the person said.
 */
const Connect = (
  h: H,
  model: TabPlayerModel,
  said: ReadonlyArray<{ id: string; text: string; from: string; page: boolean }>,
) =>
  model.threadOpen
    ? h.section
        .class("panel", "thread", "connect")
        .attrs({ "aria-label": "Connect an agent" })
        .children(
          h.button
            .class("thread-head")
            .attrs({ type: "button", "aria-expanded": "true", title: "Fold" })
            .on("click", TabPlayerMessage.ClickedThreadFold())
            .children(
              h.span.children("Connect an agent"),
              h.span.class("muted"),
              Icon(h, "chevronDown"),
            ),
          h.div
            .class("connect-body")
            .children(
              h.p
                .class("muted")
                .children(
                  "Run this in a terminal to start Claude Code with this piece's tools. Then ask from here.",
                ),
              h.pre.children(h.code.children(CONNECT_AGENT)),
              h.div
                .class("row-end")
                .children(
                  h.button
                    .class("btn")
                    .attrs({ type: "button" })
                    .on("click", TabPlayerMessage.ClickedCopyConnect())
                    .children("Copy command"),
                ),
            ),
          said.length > 0 &&
            h.div.class("thread-scroll").children(
              h.div.class("thread-list").children(
                said.map((item) =>
                  h.div
                    .key(item.id)
                    .class("thread-ask")
                    .children(
                      h.p
                        .class(item.from === "you" ? "you" : "agent", item.page && "failed")
                        .children(item.text),
                    ),
                ),
              ),
            ),
        )
    : h.button
        .class("connect-pill")
        .attrs({ type: "button", "aria-expanded": "false" })
        .on("click", TabPlayerMessage.ClickedThreadFold())
        .children(h.span.class("dot"), "Connect an agent");

/**
 * The conversation about the piece: what the person said, what agents answered, with links to the takes they offered,
 * and what the page itself had to say. Newest at the bottom, folded to its header with the fold button. With an agent
 * connected, nothing shows until something was said.
 */
export const Thread = (h: H, model: TabPlayerModel) => {
  // Each note follows the message it is about; one whose message hasn't come back yet goes last.
  const placed = new Set(model.messages.map((message) => message.id));
  const notes = (after: string | undefined) =>
    model.notes
      .filter((note) => (after === undefined ? !placed.has(note.after) : note.after === after))
      .map((note) => ({ id: note.id, text: note.text, from: "page" as const, page: true }));
  const said = [
    ...model.messages.flatMap((message) => [{ ...message, page: false }, ...notes(message.id)]),
    ...notes(undefined),
  ];
  const last = said.at(-1);

  if (model.agents.length === 0) {
    return Connect(h, model, said);
  }
  const waiting = last?.from === "you";
  const status = waiting ? "An agent is on it…" : (last?.text ?? "");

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
            h.span.children(`Agent · ${model.agents.map((agent) => agent.name).join(", ")}`),
            h.span.class("muted").children(model.threadOpen ? "" : status),
            Icon(h, "chevronDown"),
          ),
        model.threadOpen &&
          h.div.class("thread-scroll").children(
            h.div.class("thread-list").children(
              said.map((item) =>
                h.div
                  .key(item.id)
                  .class("thread-ask")
                  .children(
                    h.p
                      .class(item.from === "you" ? "you" : "agent", item.page && "failed")
                      .children(item.text),
                    !item.page &&
                      "takes" in item &&
                      item.takes &&
                      h.div.class("thread-takes").children(
                        item.takes.flatMap((id) => {
                          const take = model.takes.find((each) => each.id === id);

                          return take
                            ? [
                                h.button
                                  .key(id)
                                  .class("btn")
                                  .attrs({ type: "button", title: "Audition this take" })
                                  .on("click", TabPlayerMessage.ClickedTakeLink({ take: id }))
                                  .children(Icon(h, "play"), take.label),
                              ]
                            : [];
                        }),
                      ),
                  ),
              ),
              waiting && h.p.class("agent", "muted").children("An agent is on it…"),
            ),
          ),
      )
  );
};
