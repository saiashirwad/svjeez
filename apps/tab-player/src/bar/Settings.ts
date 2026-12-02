import type { Html } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import { Number as Num } from "effect";
import { Icon } from "../ui/icons.ts";
import { stepOf } from "../ui/keys.ts";
import { LookEditor } from "./LookEditor.ts";
import { TUNINGS, words } from "../doc/score.ts";
import { TabPlayerMessage } from "../app/state.ts";
import { History } from "./History.ts";
import type { TabPlayerModel } from "../app/state.ts";

type H = Html.H<TabPlayerMessage>;

const SIZE = { min: 9, max: 20 };

/** The top of the View panel: the tab's size and the guitar's tuning, set once and left. */
const Basics = (h: H, model: TabPlayerModel, tuning: ReadonlyArray<string>) => {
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

/** View: size, tuning, then how the tab is drawn and which notes are marked. */
const ViewPopover = (h: H, model: TabPlayerModel, tuning: ReadonlyArray<string>) =>
  Popover(h, {
    key: "look",
    props: { open: model.popup === "look", align: "end", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenLookPopover(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseLookPopover(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({
            element: h.button.class("ib").attrs({
              type: "button",
              title: "View: size, tuning, look, highlights",
              "aria-label": "View",
              "aria-pressed": String(popover.open),
            }),
          })
          .children(Icon(h, "sliders")),
        popover
          .portal(h.dialog.class("portal"))
          ?.children(
            popover
              .positioner(h.div.class("positioner"))
              .children(
                popover
                  .popup(h.div.class("panel").attr("style", "width: 340px"))
                  .children(Basics(h, model, tuning), LookEditor(h, model)),
              ),
          ),
      ),
  });

/** "Edit as text": the passage's measures (or the whole piece) as tab text, applied as one edit. */
const TextPopover = (h: H, model: TabPlayerModel, label: string) =>
  Popover(h, {
    key: "text",
    props: { open: model.popup === "text", align: "end", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenTextPopover(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseTextPopover(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({
            element: h.button.class("ib").attrs({
              type: "button",
              title: "Edit as text",
              "aria-label": "Edit as text",
              "aria-pressed": String(popover.open),
            }),
          })
          .children(Icon(h, "doc")),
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

/** The end of the bar: the view (size, tuning, look), editing as text, history, and what went wrong drawing. */
export const Settings = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    /** The tuning's names, highest string first. */
    readonly tuning: ReadonlyArray<string>;
    /** What "Edit as text" edits: "m. 3–4", or "the piece". */
    readonly textLabel: string;
    /** Why the last drawing failed, if it did. */
    readonly error: string | undefined;
  },
) => {
  const { model, error } = options;
  const problem = error ?? model.configError ?? undefined;

  return [
    ViewPopover(h, model, options.tuning),
    TextPopover(h, model, options.textLabel),
    History(h, model),
    problem !== undefined &&
      h.span.class("alert").attrs({ role: "alert", title: problem }).children(h.i, problem),
  ];
};
