import type { Html } from "@effect/ui/html";
import { NOTE_LABELS, TabPlayerMessage } from "../app/state.ts";
import type { NoteLabels, TabPlayerModel } from "../app/state.ts";
import { LookEditor } from "../bar/LookEditor.ts";
import { Basics } from "../bar/Settings.ts";

const LABELS: ReadonlyArray<{
  readonly labels: NoteLabels;
  readonly text: string;
  readonly title: string;
}> = [
  { labels: "frets", text: "Frets", title: "Fret numbers only" },
  { labels: "roots", text: "Roots", title: "Mark each chord's root" },
  { labels: "degrees", text: "Degrees", title: "Name each note against its chord" },
  { labels: "positions", text: "Positions", title: "Bracket the hand's positions over the staff" },
];

/**
 * The sidebar's Display tab: what the notes say, then score size, tuning, look sliders, highlight layers, and look
 * config.
 */
export const Display = (
  h: Html.H<TabPlayerMessage>,
  options: { readonly model: TabPlayerModel; readonly tuning: ReadonlyArray<string> },
) => {
  const chosen =
    options.model.layers.findLast(({ id }) => NOTE_LABELS.some((each) => each === id))?.id ??
    "frets";

  return h.div.class("side-stack").children(
    h.section.class("side-block").children(
      h.span.class("side-label").children("Note labels"),
      h.div
        .class("seg", "four")
        .attrs({ role: "group", "aria-label": "Note labels" })
        .children(
          LABELS.map(({ labels, text, title }) =>
            h.button
              .class("seg-item")
              .key(labels)
              .attrs({ type: "button", title, "aria-pressed": String(labels === chosen) })
              .on("click", TabPlayerMessage.ChoseNoteLabels({ labels }))
              .children(text),
          ),
        ),
    ),
    h.section
      .class("side-block", "side-display")
      .children(Basics(h, options.model, options.tuning), LookEditor(h, options.model)),
  );
};
