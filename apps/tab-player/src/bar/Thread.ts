import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { Icon } from "../ui/icons.ts";

type H = Html.H<TabPlayerMessage>;

/** How to connect Claude Code to this server as the piece's agent. */
export const CONNECT_AGENT = `claude --mcp-config '{"mcpServers":{"tab":{"type":"http","url":"http://localhost:5300/mcp"}}}'`;

/**
 * The conversation about the piece: what the person said, what agents answered, with links to the takes they offered,
 * and what the page itself had to say. Newest at the bottom, folded to its header with the fold button. Nothing shows
 * until something was said.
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
  const waiting = last?.from === "you" && model.agents.length > 0;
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
            h.span.children(
              model.agents.length > 0
                ? `Agent · ${model.agents.map((agent) => agent.name).join(", ")}`
                : "Agent · none connected",
            ),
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
