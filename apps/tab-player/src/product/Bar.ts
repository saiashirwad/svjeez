import type { Html } from "@effect/ui/html";
import { FocusField } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { ProductMessage } from "./model.ts";
import type { NewMode, ProductModel } from "./model.ts";

type H = Html.H<ProductMessage>;

/** The left of the bar: the library and the piece's name. */
export const Lead = (h: H, model: ProductModel) =>
  h.div.class("lead").children(
    h.button
      .class("ib")
      .attrs({
        type: "button",
        title: "Library (⌘O)",
        "aria-label": "Library",
        "aria-pressed": String(model.drawer),
      })
      .on("click", ProductMessage.ToggledDrawer())
      .children(Icon(h, "library")),
    h.button
      .class("score-name")
      .attrs({ type: "button", title: "Library (⌘O)" })
      .on("click", ProductMessage.ToggledDrawer())
      .children(model.pieces?.find((piece) => piece.id === model.pieceId)?.title || "Untitled"),
  );

/** The right of the bar: the piece's menu, export and import. */
export const Tail = (h: H, model: ProductModel) =>
  h.div.class("tail").children(
    h.div.class("popover").children(
      h.button
        .class("ib")
        .attrs({
          type: "button",
          title: "Piece menu",
          "aria-label": "Piece menu",
          "aria-pressed": String(model.menu),
        })
        .on("click", ProductMessage.ToggledMenu())
        .children(Icon(h, "more")),
      model.menu && [
        h.div.class("scrim").on("click", ProductMessage.ToggledMenu()),
        h.div
          .class("panel", "drop")
          .attrs({ role: "dialog", style: "width: 220px" })
          .children(
            h.div
              .class("stack-v", "tight")
              .children(
                h.button
                  .class("row")
                  .attrs({ type: "button" })
                  .on("click", ProductMessage.ClickedExport())
                  .children(Icon(h, "download"), "Export .json"),
                h.button
                  .class("row")
                  .attrs({ type: "button" })
                  .on("click", ProductMessage.ClickedImport())
                  .children("Import .json or .txt"),
              ),
          ),
      ],
    ),
  );

const MODES: ReadonlyArray<{
  readonly mode: NewMode;
  readonly label: string;
  readonly hint: string;
}> = [
  { mode: "blank", label: "Blank", hint: "One empty measure in 4/4." },
  {
    mode: "changes",
    label: "From changes",
    hint: "Bars between |, chords share a bar, % repeats the bar before, optional key: C. 4/4 only.",
  },
  {
    mode: "text",
    label: "Paste tab",
    hint: "Tab text as the editor writes it: q 0/6 2/6 | e 3/5 5/5 …",
  },
];

const EXAMPLE = "key: C\n| Dm7 | G7 | Cmaj7 | % |\n| Dm7 G7 | Cmaj7 | Am7 D7 | G7 |";

/** The "New" dialog: a blank piece, one from a lead sheet's changes, or one from pasted tab text. */
export const NewPiece = (h: H, model: ProductModel) => {
  const { creating } = model;

  if (creating === null) {
    return false;
  }
  const chosen = MODES.find((each) => each.mode === creating.mode);

  return [
    h.div.class("scrim").on("click", ProductMessage.CancelledNew()),
    h.div
      .class("changes", "panel")
      .attrs({ role: "dialog", "aria-label": "New piece" })
      .children(
        h.b.children("New piece"),
        h.div.class("duo").children(
          MODES.map((each) =>
            h.button
              .key(each.mode)
              .class("btn", each.mode === creating.mode && "primary")
              .attrs({ type: "button", "aria-pressed": String(each.mode === creating.mode) })
              .on("click", ProductMessage.ChoseNewMode({ mode: each.mode }))
              .children(each.label),
          ),
        ),
        h.input
          .class("field")
          .attrs({ "aria-label": "Title", placeholder: "Title", spellcheck: "false" })
          .value(creating.title)
          .on("input", ({ value }) => ProductMessage.TypedNew({ field: "title", text: value }))
          .on("keydown", ({ key }) =>
            key === "Enter" && creating.mode === "blank"
              ? ProductMessage.SubmittedNew()
              : undefined,
          )
          .onMount(FocusField()),
        creating.mode !== "blank" &&
          h.textarea
            .attrs({
              "aria-label": creating.mode === "changes" ? "Chord changes" : "Tab text",
              placeholder: creating.mode === "changes" ? EXAMPLE : "q 0/6 2/6 3/6 5/6 |",
              rows: "7",
              spellcheck: "false",
            })
            .value(creating.text)
            .on("input", ({ value }) => ProductMessage.TypedNew({ field: "text", text: value }))
            .on("keydown", ({ key, meta, ctrl }) =>
              key === "Enter" && (meta || ctrl) ? ProductMessage.SubmittedNew() : undefined,
            ),
        chosen && h.p.class("muted", "note").children(chosen.hint),
        creating.problem !== null &&
          h.p.class("problem").attrs({ role: "alert" }).children(creating.problem),
        h.div
          .class("row-end")
          .children(
            h.button
              .class("btn")
              .attrs({ type: "button" })
              .on("click", ProductMessage.CancelledNew())
              .children("Cancel"),
            h.button
              .class("btn", "primary")
              .attrs({ type: "button" })
              .on("click", ProductMessage.SubmittedNew())
              .children("Create"),
          ),
      ),
  ];
};

/** Shown over the page when the piece in the address is not in the library. */
export const Missing = (h: H, model: ProductModel) =>
  model.pieces !== null &&
  model.pieceId !== null &&
  !model.pieces.some((piece) => piece.id === model.pieceId) &&
  h.div
    .class("missing")
    .attrs({ role: "alert" })
    .children(
      h.div
        .class("panel")
        .children(
          h.b.children("This piece doesn't exist"),
          h.button
            .class("btn", "primary")
            .attrs({ type: "button" })
            .on("click", ProductMessage.ToggledDrawer())
            .children("Open the library"),
        ),
    );
