import type { Html } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import { Icon } from "../ui/icons.ts";
import { LookEditor } from "./LookEditor.ts";
import { TUNINGS, words } from "../doc/score.ts";
import { TabPlayerMessage } from "../app/state.ts";
import { History } from "./History.ts";
import type { TabPlayerModel } from "../app/state.ts";

type H = Html.H<TabPlayerMessage>;

const TuningPopover = (h: H, model: TabPlayerModel, tuning: ReadonlyArray<string>) => {
  const preset = TUNINGS.find((each) => words(each.notes).join(" ") === tuning.join(" "));

  return Popover(h, {
    key: "tuning",
    props: { open: model.popup === "tuning", align: "end", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenTuningPopover(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseTuningPopover(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({ element: h.button.class("chip").attrs({ type: "button", title: "Tuning" }) })
          .children(
            h.span.class("num").children(preset?.short ?? "Custom"),
            Icon(h, "chevronDown"),
          ),
        popover.portal(h.dialog.class("portal"))?.children(
          popover.positioner(h.div.class("positioner")).children(
            popover.popup(h.div.class("panel").attr("style", "width: 320px")).children(
              h.div
                .class("menu")
                .attr("role", "menu")
                .children(
                  TUNINGS.map((each) =>
                    h.button
                      .class("row")
                      .key(each.name)
                      .attrs({
                        type: "button",
                        role: "menuitemradio",
                        "aria-checked": String(each === preset),
                      })
                      .on("click", TabPlayerMessage.ClickedTuningPreset({ notes: each.notes }))
                      .children(
                        h.span.class("check").children(each === preset && Icon(h, "check")),
                        h.span.children(each.name),
                        h.span.class("mono", "muted").children(each.notes),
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
                    .on("input", ({ value }) =>
                      TabPlayerMessage.UpdatedCustomTuning({ text: value }),
                    )
                    .on("keydown", ({ key }) =>
                      key === "Enter"
                        ? TabPlayerMessage.PressedCustomTuningKey({ key })
                        : undefined,
                    ),
                ),
            ),
          ),
        ),
      ),
  });
};

const LookPopover = (h: H, model: TabPlayerModel) =>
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
              title: "Look",
              "aria-label": "Look",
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
                  .children(LookEditor(h, model)),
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

/** The end of the bar: tuning, the look, editing as text, history, and what went wrong drawing. */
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
    TuningPopover(h, model, options.tuning),
    LookPopover(h, model),
    TextPopover(h, model, options.textLabel),
    History(h, model),
    problem !== undefined &&
      h.span.class("alert").attrs({ role: "alert", title: problem }).children(h.i, problem),
  ];
};
