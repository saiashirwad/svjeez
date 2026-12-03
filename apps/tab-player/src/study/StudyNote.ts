import type { Html } from "@effect/ui/html";
import type { Fretted } from "@svjeez/tab";
import { TabPlayerMessage } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import type { Reading } from "./harmony.ts";

type H = Html.H<TabPlayerMessage>;

/**
 * The note the study view is on, in a strip of constant height between the harmony bar and the neck: its name large,
 * its degree over the chord in the colour of its function, where the line goes next and came from, and the other
 * places to play it as chips that point at their spot on the neck while hovered. It is the note picked, else the one
 * playing, else the first of the measures, so it is never empty.
 */
export const StudyNote = (
  h: H,
  options: {
    readonly reading: Reading | undefined;
    /** Why this note: it was picked, it is playing, or it is the first of the measures. */
    readonly why: "picked" | "playing" | "first";
    readonly alternatives: ReadonlyArray<Fretted>;
    readonly tuning: ReadonlyArray<string>;
    readonly spot: { readonly string: number; readonly fret: number } | null;
    /** The sidebar's form: a label and its value to a row, stacked. */
    readonly compact?: boolean;
  },
) => {
  const { reading, why, alternatives, tuning, spot, compact } = options;
  const move = (step: Reading["next"]) =>
    step
      ? h.span.class("sn-move").children(h.b.children(chordText(step.name)), ` · ${step.step}`)
      : h.span.class("sn-move", "none").children("none");

  return h.section
    .class("study-note", compact === true && "compact")
    .attrs({ "aria-label": "Note", "aria-live": "polite" })
    .children(
      reading
        ? [
            h.div
              .class("sn-cell")
              .children(
                h.span
                  .class("sn-label")
                  .children(
                    why === "picked"
                      ? "Note"
                      : why === "playing"
                        ? "Note · playing"
                        : "Note · first",
                  ),
                h.span.class("sn-name").children(chordText(reading.name)),
              ),
            h.div
              .class("sn-cell")
              .children(
                h.span.class("sn-label").children("Role"),
                h.span
                  .class("sn-role", reading.roleKind, reading.degree === "R" && "root")
                  .children(
                    h.b.class("sn-degree").children(reading.degree ?? "·"),
                    reading.chord !== undefined &&
                      h.span.class("sn-of").children(` of ${reading.chord}`),
                    reading.role !== undefined && h.i.class("sn-tag").children(reading.role),
                  ),
                reading.approach !== undefined &&
                  h.span.class("sn-sub").children(chordText(reading.approach)),
              ),
            h.div
              .class("sn-cell")
              .children(h.span.class("sn-label").children("Next"), move(reading.next)),
            h.div
              .class("sn-cell")
              .children(h.span.class("sn-label").children("From"), move(reading.from)),
            h.div.class("sn-cell").children(
              h.span.class("sn-label").children("Also at"),
              why === "picked" && alternatives.length > 0
                ? h.span.class("sn-chips").children(
                    alternatives.map(({ string, fret }) =>
                      h.span
                        .class("sn-chip", spot?.string === string && spot.fret === fret && "on")
                        .key(`${string}/${fret}`)
                        .attrs({
                          tabindex: "0",
                          title: `String ${tuning[string - 1] ?? string}, fret ${fret}`,
                        })
                        .on(
                          "mouseenter",
                          TabPlayerMessage.HoveredStudySpot({ spot: { string, fret } }),
                        )
                        .on("mouseleave", TabPlayerMessage.HoveredStudySpot({ spot: null }))
                        .on("focus", TabPlayerMessage.HoveredStudySpot({ spot: { string, fret } }))
                        .on("blur", TabPlayerMessage.HoveredStudySpot({ spot: null }))
                        .children(h.b.children(tuning[string - 1] ?? ""), ` ${fret}`),
                    ),
                  )
                : h.span
                    .class("sn-sub")
                    .children(why === "picked" ? "none" : "Click a note to see them"),
            ),
          ]
        : h.span.class("sn-hint").children("Click a note, or press play"),
    );
};
