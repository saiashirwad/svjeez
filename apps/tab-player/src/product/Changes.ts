import type { Html } from "@effect/ui/html";
import { FocusField } from "../ui/IconButton.ts";
import { ProductMessage } from "./model.ts";
import type { ProductModel } from "./model.ts";

type H = Html.H<ProductMessage>;

const EXAMPLE = "key: C\n| Dm7 | G7 | Cmaj7 | % |\n| Dm7 G7 | Cmaj7 | Am7 D7 | G7 |";

/** The "New from changes" dialog: chord changes in, a score of rests with chord markers out. */
export const Changes = (h: H, model: ProductModel) =>
  model.changes !== null && [
    h.div.class("scrim").on("click", ProductMessage.CancelledChanges()),
    h.div
      .class("changes", "panel")
      .attrs({ role: "dialog", "aria-label": "New from changes" })
      .children(
        h.b.children("New from changes"),
        h.input
          .class("field")
          .attrs({ "aria-label": "Title", placeholder: "Title", spellcheck: "false" })
          .value(model.changes.title)
          .on("input", ({ value }) => ProductMessage.TypedChanges({ field: "title", text: value })),
        h.textarea
          .attrs({
            "aria-label": "Chord changes",
            placeholder: EXAMPLE,
            rows: "7",
            spellcheck: "false",
          })
          .value(model.changes.text)
          .on("input", ({ value }) => ProductMessage.TypedChanges({ field: "text", text: value }))
          .on("keydown", ({ key, meta, ctrl }) =>
            key === "Enter" && (meta || ctrl) ? ProductMessage.SubmittedChanges() : undefined,
          )
          .onMount(FocusField()),
        h.p
          .class("muted", "note")
          .children(
            "Bars between |, chords share a bar, % repeats the bar before, optional key: C. 4/4 only.",
          ),
        h.label.class("muted", "perline").children(
          "Bars per line",
          h.input
            .class("field", "plain")
            .attrs({ type: "number", min: "1", max: "8", "aria-label": "Bars per line" })
            .value(model.changes.perLine)
            .on("input", ({ value }) =>
              ProductMessage.TypedChanges({ field: "perLine", text: value }),
            ),
        ),
        model.changes.problem !== null &&
          h.p.class("problem").attrs({ role: "alert" }).children(model.changes.problem),
        h.div.class("row-end").children(
          h.button
            .class("btn")
            .attrs({ type: "button" })
            .on("click", ProductMessage.CancelledChanges())
            .children("Cancel"),
          h.button
            .class("btn", "primary")
            .attrs({ type: "button", ...(model.changes.text.trim() === "" && { disabled: "" }) })
            .on("click", ProductMessage.SubmittedChanges())
            .children("Create"),
        ),
      ),
  ];
