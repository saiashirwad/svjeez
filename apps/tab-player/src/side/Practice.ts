import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { Number as Num } from "effect";
import { Basics, TextRow } from "../bar/Settings.ts";
import { History } from "../bar/History.ts";
import { LookEditor } from "../bar/LookEditor.ts";
import { SelectionBar } from "../bar/SelectionBar.ts";
import { SoundMix } from "../bar/Sound.ts";
import { VampChip } from "../bar/VampChip.ts";
import { NOTE_LABELS, TabPlayerMessage } from "../app/state.ts";
import type { NoteLabels, TabPlayerModel } from "../app/state.ts";
import { Icon } from "../ui/icons.ts";
import { stepOf } from "../ui/keys.ts";

type H = Html.H<TabPlayerMessage>;

const SPEED = { min: 50, max: 150 };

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

/** A block's small heading, as the study view's labels are. */
const Heading = (h: H, text: string) => h.span.class("side-label").children(text);

/**
 * The sidebar's Practice tab: the passage and its loop, drills, what is heard, how fast, what the notes say, editing as
 * text and the history, and at the bottom, folded, how the tab is drawn.
 */
export const Practice = <const Drills extends View.Input<TabPlayerMessage, unknown>>(
  h: H,
  options: {
    readonly model: TabPlayerModel;
    /** "m. 3–5" for the passage, if there is one. */
    readonly passage: string | undefined;
    readonly takes: number;
    /** What the loop covers, if it is looping. */
    readonly loop: string | undefined;
    /** What "Edit as text" edits: "m. 3–4", or "the piece". */
    readonly textLabel: string;
    /** The tuning's names, highest string first. */
    readonly tuning: ReadonlyArray<string>;
    readonly bpm: number;
    /** The drills control, which opens its list beside the sidebar. */
    readonly drills: Drills;
  },
) => {
  const { model, passage, loop, bpm, drills } = options;
  const speed = Math.round(model.rate * 100);
  const share = (speed - SPEED.min) / (SPEED.max - SPEED.min);
  const nudge = (by: number) =>
    TabPlayerMessage.MovedRateSlider({
      rate: Num.clamp(speed + by, { minimum: SPEED.min, maximum: SPEED.max }) / 100,
    });
  const chosen =
    model.layers.findLast(({ id }) => NOTE_LABELS.some((each) => each === id))?.id ?? "frets";

  return h.div.class("side-stack").children(
    h.section
      .class("side-block")
      .children(
        Heading(h, "Passage"),
        h.div
          .class("side-row")
          .children(
            passage === undefined
              ? h.span.class("muted").children("Select measures in the score")
              : SelectionBar(h, { label: passage, takes: options.takes }),
          ),
        h.div
          .class("side-row")
          .children(
            h.span.class("muted").children("Loop"),
            h.b.children(loop ?? "Off"),
            h.span.class("grow"),
            loop !== undefined
              ? h.button
                  .class("btn")
                  .attrs({ type: "button" })
                  .on("click", TabPlayerMessage.ClearedLoop())
                  .children("Clear")
              : passage !== undefined &&
                  h.button
                    .class("btn")
                    .attrs({ type: "button" })
                    .on("click", TabPlayerMessage.ClickedLoopSelection())
                    .children(Icon(h, "repeat"), "Loop it"),
          ),
        model.vamp !== null && h.div.class("side-row").children(VampChip(h, model.vamp.symbol)),
        h.div.class("side-row").children(h.span.class("muted").children("Drills"), drills),
      ),
    h.section.class("side-block").children(Heading(h, "Sound"), SoundMix(h, model)),
    h.section.class("side-block").children(
      Heading(h, "Speed"),
      h.div.class("look-row").children(
        h.span.class("muted").children(`${(bpm * (speed / 100)) | 0} bpm`),
        h.input
          .class("slider")
          .attrs({
            type: "range",
            "aria-label": "Speed",
            min: String(SPEED.min),
            max: String(SPEED.max),
            step: "5",
            style: `--share: ${share * 100}%`,
          })
          .value(String(speed))
          .on("input", ({ value }) =>
            TabPlayerMessage.MovedRateSlider({ rate: Number(value) / 100 }),
          )
          // The arrow keys step the slider here, so the page's own arrow keys (beat stepping) don't also hear them.
          .on(
            "keydown",
            ({ key, shift }) =>
              stepOf(key) === 0 ? undefined : nudge(stepOf(key) * (shift ? 10 : 5)),
            {
              preventDefault: true,
            },
          ),
        h.span.class("val").children(`${speed}%`),
      ),
    ),
    h.section.class("side-block").children(
      Heading(h, "Note labels"),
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
      .class("side-block", "side-rows")
      .children(TextRow(h, model, options.textLabel), History(h, model)),
    h.section.class("side-block").children(
      h.button
        .class("side-fold")
        .attrs({ type: "button", "aria-expanded": String(model.displayOpen) })
        .on("click", TabPlayerMessage.ClickedDisplayFold())
        .children("Display", Icon(h, "chevronDown")),
      model.displayOpen &&
        h.div
          .class("side-display")
          .children(Basics(h, model, options.tuning), LookEditor(h, model)),
    ),
  );
};
