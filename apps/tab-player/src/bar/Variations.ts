import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { setAt } from "../product/variations.ts";
import type { Variation, VariationAction } from "../product/variations.ts";
import { FocusSelect } from "../ui/IconButton.ts";
import { IconButton } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";

type H = Html.H<TabPlayerMessage>;

const vary = (action: VariationAction) => TabPlayerMessage.Varied({ action });

/** "m. 3", or "m. 3–5". */
export const measuresLabel = ([a, b]: readonly [number, number]) =>
  a === b ? `m. ${a}` : `m. ${a}–${b}`;

const Row = (h: H, model: TabPlayerModel, variation: Variation, readOnly: boolean) => {
  const { audition, renaming } = model.variations;
  const on = audition === variation.id;

  return h.div
    .key(variation.id)
    .class("var", on && "on")
    .children(
      renaming?.id === variation.id
        ? h.input
            .class("field", "plain", "var-name")
            .attrs({ type: "text", "aria-label": "Variation name" })
            .value(renaming.text)
            .on("input", ({ value }) => vary({ _tag: "TypeRename", text: value }))
            .on("keydown", ({ key }) =>
              key === "Enter"
                ? vary({ _tag: "CommitRename" })
                : key === "Escape"
                  ? vary({ _tag: "CancelRename" })
                  : undefined,
            )
            .on("blur", vary({ _tag: "CommitRename" }))
            .onMount(FocusSelect())
        : h.button
            .class("var-main")
            .attrs({
              type: "button",
              title: "Play this version on the loop",
              "aria-pressed": String(on),
            })
            .on("click", vary({ _tag: "Audition", id: variation.id }))
            .children(
              h.span.class("var-label").children(variation.label),
              variation.source === "agent" && h.span.class("var-tag").children("agent"),
            ),
      IconButton(h, {
        label: readOnly ? "This score is view only" : "Use this: replace the measures with it",
        icon: "check",
        small: true,
        onClick: vary({ _tag: "Use", id: variation.id }),
      }),
      IconButton(h, {
        label: "Rename",
        icon: "pencil",
        small: true,
        onClick: vary({ _tag: "StartRename", id: variation.id }),
      }),
      IconButton(h, {
        label: "Delete",
        icon: "trash",
        small: true,
        onClick: vary({ _tag: "Delete", id: variation.id }),
      }),
    );
};

/**
 * The variations of the measures the panel is open for: the score as it is, then each kept version. Clicking one shows
 * and plays it in place of the measures, on the loop; "Use this" makes it an edit. Nothing shows while it is closed.
 */
export const Variations = (h: H, model: TabPlayerModel, readOnly: boolean) => {
  const { open, audition, sets } = model.variations;

  if (!open) {
    return false;
  }
  const variations = setAt(sets, open)?.variations ?? [];

  return h.section
    .class("panel", "variations")
    .attrs({ "aria-label": "Variations" })
    .children(
      h.div.class("var-head").children(
        h.b.children(`Variations · ${measuresLabel(open)}`),
        IconButton(h, {
          label: "Close (Esc)",
          icon: "x",
          small: true,
          onClick: vary({ _tag: "Close" }),
        }),
      ),
      h.div.class("var-list").children(
        h.div.class("var", audition === null && "on").children(
          h.button
            .class("var-main")
            .attrs({ type: "button", title: "The score as it is" })
            .on("click", vary({ _tag: "Audition", id: null }))
            .children(h.span.class("var-label").children("Current")),
        ),
        variations.map((variation) => Row(h, model, variation, readOnly)),
      ),
      variations.length === 0 &&
        h.p
          .class("muted", "note")
          .children("Keep the current measures, or ask an agent for options: they show up here."),
      h.button
        .class("row")
        .attrs({ type: "button" })
        .on("click", vary({ _tag: "Keep" }))
        .children(Icon(h, "plus"), "Keep current as variation"),
      variations.length > 0 &&
        h.p
          .class("muted", "note")
          .children(h.kbd.children("["), " ", h.kbd.children("]"), " step through them"),
    );
};
