import type { Html } from "@effect/ui/html";
import type { Take, TakeId } from "../../model/passage.ts";
import { TabPlayerMessage } from "../app/state.ts";
import { ago } from "../ui/ago.ts";
import { IconButton } from "../ui/IconButton.ts";

type H = Html.H<TabPlayerMessage>;

/**
 * The passage's takes: versions of its measures, from agents or kept by the person. Clicking one (or ← →) shows and
 * loops it in place of the measures; Enter or the check keeps it, as one undoable edit; Backspace or × discards it.
 */
export const Takes = (
  h: H,
  options: {
    readonly label: string;
    readonly takes: ReadonlyArray<Take>;
    readonly audition: TakeId | null;
  },
) =>
  options.takes.length > 0 &&
  h.section
    .class("panel", "takes")
    .attrs({ "aria-label": "Takes" })
    .children(
      h.div.class("take-head").children(
        h.b.children(`Takes · ${options.label}`),
        options.audition !== null &&
          IconButton(h, {
            label: "Back to the piece (Esc)",
            icon: "x",
            small: true,
            onClick: TabPlayerMessage.ClickedStopAudition(),
          }),
      ),
      h.div.class("take-list").children(
        h.div
          .class("take", options.audition === null && "on")
          .children(
            h.button
              .class("take-main")
              .attrs({ type: "button", title: "The piece as it is" })
              .on("click", TabPlayerMessage.ClickedStopAudition())
              .children(h.span.class("take-label").children("Current")),
          ),
        options.takes.map((take) => {
          const on = options.audition === take.id;

          return h.div
            .key(take.id)
            .class("take", on && "on")
            .children(
              h.button
                .class("take-main")
                .attrs({
                  type: "button",
                  title: "Play this take in place, on a loop",
                  "aria-pressed": String(on),
                })
                .on("click", TabPlayerMessage.ClickedTake({ take: take.id }))
                .children(
                  h.span.class("take-label").children(take.label),
                  h.span.class("take-tag").children(`${take.author} · ${ago(take.created)}`),
                ),
              on &&
                IconButton(h, {
                  label: "Keep this take (Enter)",
                  icon: "check",
                  small: true,
                  onClick: TabPlayerMessage.ClickedKeepTake(),
                }),
              IconButton(h, {
                label: "Discard (Backspace)",
                icon: "trash",
                small: true,
                onClick: TabPlayerMessage.ClickedDiscardTake({ take: take.id }),
              }),
            );
        }),
      ),
      h.p
        .class("muted", "note")
        .children(
          h.kbd.children("←"),
          " ",
          h.kbd.children("→"),
          " audition · ",
          h.kbd.children("Enter"),
          " keep · ",
          h.kbd.children("⌫"),
          " discard",
        ),
    );
