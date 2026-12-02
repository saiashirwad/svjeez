import type { Html } from "@effect/ui/html";
import type { PieceSummary } from "../../model/protocol.ts";
import { ago } from "../ui/ago.ts";
import { FocusSelect } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { ProductMessage } from "./model.ts";
import type { ProductModel } from "./model.ts";

type H = Html.H<ProductMessage>;

const Row = (h: H, model: ProductModel, piece: PieceSummary) => {
  const renaming = model.rename?.id === piece.id ? model.rename : null;

  return h.div
    .key(piece.id)
    .class("lib-row", piece.id === model.pieceId && "current")
    .children(
      renaming
        ? h.input
            .class("field", "plain")
            .attrs({ "aria-label": "Title", spellcheck: "false" })
            .value(renaming.title)
            .on("input", ({ value }) => ProductMessage.TypedRename({ text: value }))
            .on("keydown", ({ key }) =>
              key === "Enter"
                ? ProductMessage.CommittedRename()
                : key === "Escape"
                  ? ProductMessage.CancelledRename()
                  : undefined,
            )
            .on("blur", ProductMessage.CommittedRename())
            .onMount(FocusSelect())
        : h.button
            .class("lib-title")
            .attrs({ type: "button" })
            .on("click", ProductMessage.ClickedPiece({ id: piece.id }))
            .children(piece.title === "" ? "Untitled" : piece.title),
      h.div
        .class("lib-meta", "muted")
        .children(
          `${piece.measures} ${piece.measures === 1 ? "measure" : "measures"} · ${ago(piece.updated)}`,
        ),
      model.deleting === piece.id
        ? h.div
            .class("lib-confirm")
            .children(
              h.span.children("Delete this piece?"),
              h.button
                .class("btn", "danger")
                .attrs({ type: "button" })
                .on("click", ProductMessage.ConfirmedDelete())
                .children("Delete"),
              h.button
                .class("btn")
                .attrs({ type: "button" })
                .on("click", ProductMessage.CancelledDelete())
                .children("Keep"),
            )
        : h.div.class("lib-actions").children(
            h.button
              .class("ib", "small")
              .attrs({ type: "button", title: "Rename", "aria-label": "Rename" })
              .on("click", ProductMessage.StartedRename({ id: piece.id, title: piece.title }))
              .children(Icon(h, "pencil")),
            h.button
              .class("ib", "small")
              .attrs({ type: "button", title: "Delete", "aria-label": "Delete" })
              .on("click", ProductMessage.AskedDelete({ id: piece.id }))
              .children(Icon(h, "trash")),
          ),
    );
};

/** The library: every piece on the server, newest first, in a drawer at the left. */
export const Library = (h: H, model: ProductModel) => {
  if (!model.drawer) {
    return false;
  }
  const needle = model.query.trim().toLowerCase();
  const shown = (model.pieces ?? [])
    .filter((piece) => needle === "" || piece.title.toLowerCase().includes(needle))
    .toSorted((a, b) => b.updated - a.updated);

  return [
    h.div.class("scrim", "below-bar").on("click", ProductMessage.ToggledDrawer()),
    h.aside
      .class("drawer")
      .attrs({ "aria-label": "Library" })
      .children(
        h.div
          .class("drawer-head")
          .children(
            h.b.children("Library"),
            h.button
              .class("btn")
              .attrs({ type: "button" })
              .on("click", ProductMessage.ClickedNew())
              .children(Icon(h, "plus"), "New"),
          ),
        h.input
          .class("field", "search")
          .attrs({ "aria-label": "Search pieces", placeholder: "Search", spellcheck: "false" })
          .value(model.query)
          .on("input", ({ value }) => ProductMessage.TypedQuery({ text: value })),
        h.div.class("lib-list").children(
          model.pieces === null && h.p.class("muted", "empty").children("Loading…"),
          model.pieces !== null &&
            shown.length === 0 &&
            h.p
              .class("muted", "empty")
              .children(needle === "" ? "No pieces yet." : "Nothing matches."),
          shown.map((piece) => Row(h, model, piece)),
        ),
      ),
  ];
};
