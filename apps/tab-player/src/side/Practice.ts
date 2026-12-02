import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { TextRow } from "../bar/Settings.ts";
import { History } from "../bar/History.ts";
import { SoundMix } from "../bar/Sound.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { Icon } from "../ui/icons.ts";

type H = Html.H<TabPlayerMessage>;

/**
 * The sidebar's Practice tab: the passage and its loop, drills, what is heard, editing as text and the history. How the
 * tab is drawn is the Display tab's.
 */
export const Practice = <const Drills extends View.Input<TabPlayerMessage, unknown>>(
  h: H,
  options: {
    readonly model: TabPlayerModel;
    /** "m. 3–5" for the passage, if there is one. */
    readonly passage: string | undefined;
    /** What the loop covers, if it is looping. */
    readonly loop: string | undefined;
    /** What "Edit as text" edits: "m. 3–4", or "the piece". */
    readonly textLabel: string;
    /** The drills control, which opens its list beside the sidebar. */
    readonly drills: Drills;
  },
) => {
  const { model, passage, loop, drills } = options;

  return h.div
    .class("side-stack")
    .children(
      h.section
        .class("side-block")
        .children(
          h.span.class("side-label").children("Passage"),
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
          h.div.class("side-row").children(h.span.class("muted").children("Drills"), drills),
        ),
      h.section
        .class("side-block")
        .children(h.span.class("side-label").children("Sound"), SoundMix(h, model)),
      h.section
        .class("side-block", "side-rows")
        .children(TextRow(h, model, options.textLabel), History(h, model)),
    );
};
