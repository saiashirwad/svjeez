import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import type { Moment } from "./harmony.ts";

type H = Html.H<TabPlayerMessage>;

/** The staff's left margin, where the tuning is named; the space between strings; the top margin. */
const LEFT = 56;
const GAP = 32;
const TOP = 56;
/** Width of a beat's column: a base, and more for a longer beat (its length in whole notes). */
const column = (length: number) => 54 + 200 * length;

const fix = (value: number) => String(Math.round(value * 10) / 10);

/**
 * The measures drawn large: the strings with the tuning's names, a column per beat with its fret numbers on their
 * strings, the chord symbols above and barlines between measures. A fret number is a button that picks the note.
 */
export const StudyTab = (
  h: H,
  options: {
    readonly moments: ReadonlyArray<Moment>;
    /** The strings' names, highest first. */
    readonly tuning: ReadonlyArray<string>;
    /** The picked note: its beat and string. */
    readonly picked: { readonly beat: number; readonly string: number } | null;
  },
) => {
  const { moments, tuning, picked } = options;
  const widths = moments.map(({ length }) => column(length));
  const starts = widths.map((_, at) => LEFT + widths.slice(0, at).reduce((sum, w) => sum + w, 0));
  const right = LEFT + widths.reduce((sum, w) => sum + w, 0);
  const bottom = TOP + (tuning.length - 1) * GAP;
  const y = (string: number) => TOP + (string - 1) * GAP;

  return h.svg
    .class("study-tab")
    .attrs({
      viewBox: `0 0 ${right + 24} ${bottom + 40}`,
      role: "img",
      "aria-label": "The measure's tab",
    })
    .children(
      tuning.map((name, at) =>
        h.g.key(`s${at}`).children(
          h.line.class("st-string").attrs({
            x1: String(LEFT),
            x2: String(right),
            y1: String(y(at + 1)),
            y2: String(y(at + 1)),
          }),
          h.svgText
            .class("st-tuning")
            .attrs({
              x: String(LEFT - 14),
              y: String(y(at + 1)),
              "text-anchor": "end",
              "dominant-baseline": "central",
            })
            .children(name),
        ),
      ),
      [
        LEFT,
        ...moments.flatMap(({ measure }, at) =>
          moments[at + 1]?.measure === measure ? [] : [starts[at + 1] ?? right],
        ),
      ].map((x) =>
        h.line
          .class("st-bar")
          .key(`b${x}`)
          .attrs({ x1: String(x), x2: String(x), y1: String(TOP), y2: String(bottom) }),
      ),
      moments.map((moment, at) => {
        const x = (starts[at] ?? LEFT) + (widths[at] ?? 0) / 2;

        return h.g.key(`m${moment.index}`).children(
          moment.written !== undefined &&
            moment.written !== "-" &&
            h.svgText
              .class("st-chord")
              .attrs({ x: fix((starts[at] ?? LEFT) + 6), y: String(TOP - 26) })
              .children(chordText(moment.written)),
          moment.notes.map(({ note }) =>
            h.g
              .class(
                "st-note",
                picked?.beat === moment.index && picked.string === note.string && "picked",
              )
              .key(`${note.string}`)
              .attr("role", "button")
              .on(
                "click",
                TabPlayerMessage.ClickedStudyNote({ beat: moment.index, string: note.string }),
              )
              .children(
                h.circle.attrs({ cx: fix(x), cy: String(y(note.string)), r: "14" }),
                h.svgText
                  .attrs({
                    x: fix(x),
                    y: String(y(note.string)),
                    "text-anchor": "middle",
                    "dominant-baseline": "central",
                  })
                  .children(String(note.fret)),
              ),
          ),
        );
      }),
    );
};
