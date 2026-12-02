import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { FocusField } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";

type H = Html.H<TabPlayerMessage>;

/** How to connect Claude Code to this server as the piece's agent. */
export const CONNECT_AGENT = `claude --mcp-config '{"mcpServers":{"tab":{"type":"http","url":"http://localhost:5300/mcp"}}}'`;

/**
 * The sidebar's Agent tab: who is connected, and with none, the command that connects one; then the conversation about the
 * piece, what the person said, what agents answered with links to the takes they offered, and what the page itself had
 * to say, newest at the bottom; and the input that asks, about the passage when there is one (`label`).
 */
export const Agent = (h: H, model: TabPlayerModel, label: string | undefined) => {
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
  const connected = model.agents.length > 0;
  const waiting = connected && said.at(-1)?.from === "you";

  const field = h.input
    .key(model.asking ? "asking" : "idle")
    .class("side-ask-input")
    .attrs({
      "aria-label": "Ask the agent",
      placeholder: label ? `Ask about ${label}…` : "Message the agent…",
      spellcheck: "false",
    })
    .value(model.askText)
    .on("input", ({ value }) => TabPlayerMessage.UpdatedAskText({ text: value }))
    .on("keydown", ({ key }) =>
      key === "Enter" || key === "Escape" ? TabPlayerMessage.PressedAskKey({ key }) : undefined,
    )
    .on("blur", TabPlayerMessage.BlurredAskField());

  return h.div.class("side-agent").children(
    h.section
      .class("side-block")
      .children(
        h.span.class("side-label").children("Connection"),
        h.div
          .class("side-row")
          .children(
            h.i.class("dot", connected && "on"),
            h.span.children(
              connected
                ? `Connected · ${model.agents.map((agent) => agent.name).join(", ")}`
                : "No agent connected",
            ),
          ),
        !connected && [
          h.p
            .class("muted", "note")
            .children(
              "Run this in a terminal to start Claude Code with this piece's tools. Then ask from here.",
            ),
          h.pre.class("connect").children(h.code.children(CONNECT_AGENT)),
          h.button
            .class("btn")
            .attrs({ type: "button" })
            .on("click", TabPlayerMessage.ClickedCopyConnect())
            .children(Icon(h, "copy"), "Copy command"),
        ],
      ),
    h.section.class("side-block", "side-thread").children(
      h.span.class("side-label").children("Thread"),
      said.length === 0 && !waiting
        ? h.p.class("muted", "note").children("What you ask and what agents answer shows here.")
        : h.div.class("thread-list").children(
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
    h.div.class("side-ask").children(model.asking ? field.onMount(FocusField()) : field),
  );
};
