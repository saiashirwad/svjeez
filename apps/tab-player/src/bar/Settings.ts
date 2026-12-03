import type { Html } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import { Number as Num } from "effect";
import { Icon } from "../ui/icons.ts";
import { stepOf } from "../ui/keys.ts";
import { TUNINGS, words } from "../doc/score.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";

type H = Html.H<TabPlayerMessage>;

const SIZE = { min: 9, max: 20 };

/** The top of the View panel: the tab's size and the guitar's tuning, set once and left. */
export const Basics = (h: H, model: TabPlayerModel, tuning: ReadonlyArray<string>) => {
  const preset = TUNINGS.find((each) => words(each.notes).join(" ") === tuning.join(" "));
  const share = (model.size - SIZE.min) / (SIZE.max - SIZE.min);

  return [
    h.div.class("look-row").children(
      h.span.class("muted").children("Size"),
      h.input
        .class("slider")
        .attrs({
          type: "range",
          "aria-label": "Size",
          min: String(SIZE.min),
          max: String(SIZE.max),
          step: "1",
          style: `--share: ${share * 100}%`,
        })
        .value(String(model.size))
        .on("input", ({ value }) => TabPlayerMessage.AdjustedSize({ value: Number(value) }))
        // The arrow keys step the slider here, so the page's own arrow keys (beat stepping) don't also hear them.
        .on(
          "keydown",
          ({ key }) =>
            stepOf(key) === 0
              ? undefined
              : TabPlayerMessage.AdjustedSize({
                  value: Num.clamp(model.size + stepOf(key), {
                    minimum: SIZE.min,
                    maximum: SIZE.max,
                  }),
                }),
          { preventDefault: true },
        ),
      h.span.class("val").children(String(model.size)),
    ),
    h.div.class("tunings").children(
      h.span.class("muted").children("Tuning"),
      h.div.class("tuning-presets").children(
        TUNINGS.map((each) =>
          h.button
            .class("chip")
            .key(each.name)
            .attrs({
              type: "button",
              title: `${each.name}: ${each.notes}`,
              "aria-pressed": String(each === preset),
            })
            .on("click", TabPlayerMessage.ClickedTuningPreset({ notes: each.notes }))
            .children(each.short),
        ),
      ),
      h.input
        .class("field")
        .attrs({
          type: "text",
          "aria-label": "Custom tuning",
          placeholder: `Custom, highest string first (now ${tuning.join(" ")})`,
          spellcheck: "false",
        })
        .value(model.tuningDraft)
        .on("input", ({ value }) => TabPlayerMessage.UpdatedCustomTuning({ text: value }))
        .on("keydown", ({ key }) =>
          key === "Enter" ? TabPlayerMessage.PressedCustomTuningKey({ key }) : undefined,
        ),
    ),
  ];
};

/** "Edit as text": the passage's measures (or the whole piece) as tab text, applied as one edit, opened from a row. */
export const TextRow = (h: H, model: TabPlayerModel, label: string) =>
  Popover(h, {
    key: "text",
    props: { open: model.popup === "text", side: "left", align: "start", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenTextPopover(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseTextPopover(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({
            element: h.button.class("row").attrs({
              type: "button",
              "aria-label": "Edit as text",
              "aria-expanded": String(popover.open),
            }),
          })
          .children(Icon(h, "doc"), "Edit as text", h.span.class("muted").children(label)),
        popover.portal(h.dialog.class("portal"))?.children(
          popover.positioner(h.div.class("positioner")).children(
            popover.popup(h.div.class("panel").attr("style", "width: 560px")).children(
              h.b.children(`Edit ${label} as text`),
              h.textarea
                .attrs({ "aria-label": "Tab text", spellcheck: "false", rows: "14" })
                .value(model.text.text)
                .on("input", ({ value }) => TabPlayerMessage.UpdatedText({ text: value }))
                .on("keydown", ({ key, meta, ctrl }) =>
                  key === "Enter" && (meta || ctrl)
                    ? TabPlayerMessage.ClickedApplyText()
                    : undefined,
                ),
              model.text.error !== null && h.p.class("problem").children(model.text.error),
              h.div
                .class("row-end")
                .children(
                  h.span
                    .class("muted", "note")
                    .children("Each measure starts with its note value: w h q e s t."),
                  h.button
                    .class("btn", "primary")
                    .attrs({ type: "button" })
                    .on("click", TabPlayerMessage.ClickedApplyText())
                    .children("Apply ⌘↵"),
                ),
            ),
          ),
        ),
      ),
  });
