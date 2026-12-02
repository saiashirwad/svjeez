import type { Html } from "@effect/ui/html";
import { FocusField, FocusSelect } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { ago, ProductMessage } from "./model.ts";
import type { ProductModel, ScoreItem } from "./model.ts";

type H = Html.H<ProductMessage>;

const Row = (h: H, model: ProductModel, score: ScoreItem) => {
  const mine = score.role === "owner";
  const renaming = model.rename?.id === score.id ? model.rename : null;
  const tagging = model.tagging?.id === score.id ? model.tagging : null;

  return h.div
    .key(score.id)
    .class("lib-row", score.id === model.scoreId && "current")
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
            .on("click", ProductMessage.ClickedScore({ id: score.id }))
            .children(score.title === "" ? "Untitled" : score.title),
      h.div
        .class("lib-meta", "muted")
        .children(
          ago(score.updated),
          !mine &&
            h.span
              .class("badge")
              .children("shared", score.role === "viewer" ? " · view" : " · edit"),
        ),
      h.div.class("lib-tags").children(
        score.tags.map((tag) =>
          h.span
            .key(tag)
            .class("tag")
            .children(
              tag,
              mine &&
                h.button
                  .class("tag-x")
                  .attrs({ type: "button", "aria-label": `Remove ${tag}`, title: "Remove tag" })
                  .on("click", ProductMessage.ClickedRemoveTag({ id: score.id, tag }))
                  .children("×"),
            ),
        ),
        mine &&
          (tagging
            ? h.input
                .class("field", "plain", "tag-field")
                .attrs({ "aria-label": "New tag", placeholder: "tag", spellcheck: "false" })
                .value(tagging.text)
                .on("input", ({ value }) => ProductMessage.TypedTag({ text: value }))
                .on("keydown", ({ key }) =>
                  key === "Enter"
                    ? ProductMessage.CommittedTag()
                    : key === "Escape"
                      ? ProductMessage.CancelledTag()
                      : undefined,
                )
                .on("blur", ProductMessage.CancelledTag())
                .onMount(FocusField())
            : h.button
                .class("tag", "add")
                .attrs({ type: "button", title: "Add a tag" })
                .on("click", ProductMessage.StartedTag({ id: score.id }))
                .children("+ tag")),
      ),
      mine &&
        (model.deleting === score.id
          ? h.div
              .class("lib-confirm")
              .children(
                h.span.children("Delete this score?"),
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
                .on("click", ProductMessage.StartedRename({ id: score.id, title: score.title }))
                .children(Icon(h, "pencil")),
              h.button
                .class("ib", "small")
                .attrs({ type: "button", title: "Delete", "aria-label": "Delete" })
                .on("click", ProductMessage.AskedDelete({ id: score.id }))
                .children(Icon(h, "trash")),
            )),
    );
};

/** The library: my scores and the ones shared with me, in a drawer at the left. */
export const Library = (h: H, model: ProductModel) => {
  if (!model.drawer) {
    return false;
  }
  const needle = model.query.trim().toLowerCase();
  const shown = (model.scores ?? []).filter(
    (score) =>
      needle === "" ||
      score.title.toLowerCase().includes(needle) ||
      score.tags.some((tag) => tag.toLowerCase().includes(needle)),
  );
  const mine = shown.filter((score) => score.role === "owner");
  const shared = shown.filter((score) => score.role !== "owner");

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
              .on("click", ProductMessage.ClickedNewScore())
              .children(Icon(h, "plus"), "New score"),
            model.local &&
              h.button
                .class("btn")
                .attrs({ type: "button" })
                .on("click", ProductMessage.OpenedChanges())
                .children("From changes"),
          ),
        h.input
          .class("field", "search")
          .attrs({ "aria-label": "Search scores", placeholder: "Search", spellcheck: "false" })
          .value(model.query)
          .on("input", ({ value }) => ProductMessage.TypedQuery({ text: value })),
        model.waiting > 0 &&
          h.p
            .class("muted", "empty", "waiting")
            .attrs({ role: "status" })
            .children(
              `${model.waiting} ${model.waiting === 1 ? "change" : "changes"} waiting to sync`,
            ),
        h.div.class("lib-list").children(
          model.scores === null && h.p.class("muted", "empty").children("Loading…"),
          model.scores !== null &&
            shown.length === 0 &&
            h.p
              .class("muted", "empty")
              .children(needle === "" ? "No scores yet." : "Nothing matches."),
          mine.length > 0 && h.div.class("lib-section", "muted").children("Yours"),
          mine.map((score) => Row(h, model, score)),
          shared.length > 0 && h.div.class("lib-section", "muted").children("Shared with you"),
          shared.map((score) => Row(h, model, score)),
        ),
      ),
  ];
};
