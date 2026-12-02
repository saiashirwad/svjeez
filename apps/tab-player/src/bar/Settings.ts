import type { Html } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import type { Timeline } from "@svjeez/tab";
import { Icon } from "../ui/icons.ts";
import { LookEditor } from "./LookEditor.ts";
import { TUNINGS, words } from "../doc/score.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";

type H = Html.H<TabPlayerMessage>;

const TuningPopover = (h: H, model: TabPlayerModel, locked: boolean) => {
  const preset = TUNINGS.find(
    (tuning) => words(tuning.notes).join(" ") === words(model.tuning).join(" "),
  );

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
                  TUNINGS.map((tuning) =>
                    h.button
                      .class("row")
                      .key(tuning.name)
                      .attrs({
                        type: "button",
                        role: "menuitemradio",
                        "aria-checked": String(tuning === preset),
                      })
                      .on("click", TabPlayerMessage.ClickedTuningPreset({ notes: tuning.notes }))
                      .children(
                        h.span.class("check").children(tuning === preset && Icon(h, "check")),
                        h.span.children(tuning.name),
                        h.span.class("mono", "muted").children(tuning.notes),
                      ),
                  ),
                  h.input
                    .class("field")
                    .attrs({
                      type: "text",
                      "aria-label": "Custom tuning",
                      placeholder: "Custom, highest string first",
                      spellcheck: "false",
                      readonly: locked ? "" : undefined,
                    })
                    .value(model.tuning)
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

const LookPopover = (h: H, model: TabPlayerModel, timeline: Timeline | undefined) =>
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
                  .children(LookEditor(h, model, timeline)),
              ),
          ),
      ),
  });

const ScorePopover = (h: H, model: TabPlayerModel, error: string | undefined, locked: boolean) =>
  Popover(h, {
    key: "score",
    props: { open: model.popup === "score", align: "end", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenScorePopover(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseScorePopover(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({
            element: h.button.class("ib").attrs({
              type: "button",
              title: "Score",
              "aria-label": "Score",
              "aria-pressed": String(popover.open),
            }),
          })
          .children(Icon(h, "doc")),
        popover.portal(h.dialog.class("portal"))?.children(
          popover.positioner(h.div.class("positioner")).children(
            popover.popup(h.div.class("panel").attr("style", "width: 560px")).children(
              h.textarea
                .attrs({
                  "aria-label": "Score",
                  spellcheck: "false",
                  rows: "16",
                  readonly: locked ? "" : undefined,
                })
                .value(model.doc.score)
                .on("input", ({ value }) => TabPlayerMessage.UpdatedScore({ text: value })),
              error !== undefined && h.p.class("problem").children(error),
            ),
          ),
        ),
      ),
  });

/** The end of the bar: tuning, the look and score editors, and what went wrong drawing. */
export const Settings = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly timeline: Timeline | undefined;
    /** Why the last drawing failed, if it did. */
    readonly error: string | undefined;
    /** The score may not change: a viewer's, or a past version. */
    readonly locked: boolean;
  },
) => {
  const { model, timeline, error, locked } = options;
  const problem = error ?? model.configError ?? undefined;

  return [
    TuningPopover(h, model, locked),
    LookPopover(h, model, timeline),
    ScorePopover(h, model, error, locked),
    problem !== undefined &&
      h.span.class("alert").attrs({ role: "alert", title: problem }).children(h.i, problem),
  ];
};
