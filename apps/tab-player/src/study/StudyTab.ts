import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import type { Moment } from "./harmony.ts";

type H = Html.H<TabPlayerMessage>;

/** The staff's left margin, where the tuning is named; the space between strings; the top margin. */
const LEFT = 76;
const GAP = 32;
const TOP = 56;
/** The space between the rows of degrees under the staff. */
const ROW = 22;
/** Width of a beat's column: a base, and more for a longer beat (its length in whole notes). */
const column = (length: number) => 54 + 200 * length;

const fix = (value: number) => String(Math.round(value * 10) / 10);

/**
 * The measures drawn large: the strings with the tuning's names, a column per beat with its fret numbers on their
 * strings, the chord symbols above and barlines between measures. Under the staff, each note's degree over its chord,
 * highest note first. A note is coloured by what it does against the chord: a tone, a tension or outside it, and a root
 * is ringed. A fret number is a button that picks the note.
 */
export const StudyTab = (
  h: H,
  options: {
    readonly moments: ReadonlyArray<Moment>;
    /** The strings' names, highest first. */
    readonly tuning: ReadonlyArray<string>;
    /** The picked note: its beat and string. */
    readonly picked: { readonly beat: number; readonly string: number } | null;
    /** Runs of the line that spell a triad, by the beats they start and end on, and what they say. */
    readonly groups: ReadonlyArray<{
      readonly first: number;
      readonly last: number;
      readonly label: string;
    }>;
    /** The tone each approach note leads to, by "beat/string". */
    readonly approaches: ReadonlyMap<string, string>;
  },
) => {
  const { moments, tuning, picked, groups, approaches } = options;
  const widths = moments.map(({ length }) => column(length));
  const starts = widths.map((_, at) => LEFT + widths.slice(0, at).reduce((sum, w) => sum + w, 0));
  const right = LEFT + widths.reduce((sum, w) => sum + w, 0);
  const bottom = TOP + (tuning.length - 1) * GAP;
  const y = (string: number) => TOP + (string - 1) * GAP;
  const rows = Math.max(1, ...moments.map(({ notes }) => notes.length));
  const degrees = bottom + 38;
  // Under the degrees: a row for the approach notes, then the triad groups, alternating between two levels.
  const approachAt = degrees + rows * ROW + 6;
  const afterApproach = approaches.size > 0 ? approachAt + ROW - 2 : degrees + rows * ROW - 4;
  const levels = Math.min(2, groups.length);
  const triadAt = (level: number) => afterApproach + 18 + level * (ROW + 18);
  const height = levels > 0 ? triadAt(levels - 1) + ROW + 8 : afterApproach + 12;
  const columnOf = (beat: number) => moments.findIndex(({ index }) => index === beat);

  return h.svg
    .class("study-tab")
    .attrs({
      viewBox: `0 0 ${right + 24} ${height}`,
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
      h.svgText
        .class("st-tuning")
        .attrs({
          x: String(LEFT - 14),
          y: String(degrees),
          "text-anchor": "end",
          "dominant-baseline": "central",
        })
        .children("deg"),
      approaches.size > 0 &&
        h.svgText
          .class("st-tuning")
          .attrs({
            x: String(LEFT - 14),
            y: String(approachAt),
            "text-anchor": "end",
            "dominant-baseline": "central",
          })
          .children("approach"),
      groups.map(({ first, last, label }, at) => {
        const left = (starts[columnOf(first)] ?? LEFT) + (widths[columnOf(first)] ?? 0) / 2 - 12;
        const end = (starts[columnOf(last)] ?? LEFT) + (widths[columnOf(last)] ?? 0) / 2 + 12;
        const line = triadAt(at % 2);

        return h.g
          .class("st-triad")
          .key(`t${first}`)
          .children(
            h.path.attr("d", `M${fix(left)} ${line - 6}V${line}H${fix(end)}V${line - 6}`),
            h.svgText.attrs({ x: fix(left), y: String(line + 16) }).children(label),
          );
      }),
      moments.map((moment, at) => {
        const x = (starts[at] ?? LEFT) + (widths[at] ?? 0) / 2;
        // Highest first, so the degrees read in the order the notes sit on the staff.
        const notes = moment.notes.toSorted((a, b) => b.pitch - a.pitch);

        return h.g.key(`m${moment.index}`).children(
          moment.written !== undefined &&
            moment.written !== "-" &&
            h.svgText
              .class("st-chord")
              .attrs({ x: fix((starts[at] ?? LEFT) + 6), y: String(TOP - 26) })
              .children(chordText(moment.written)),
          notes.map(({ note, role, degree }, row) => {
            const here = picked?.beat === moment.index && picked.string === note.string;
            const root = degree === "R";

            return h.g
              .key(`${note.string}`)
              .class("st-note", role, root && "root", here && "picked")
              .attr("role", "button")
              .on(
                "click",
                TabPlayerMessage.ClickedStudyNote({ beat: moment.index, string: note.string }),
              )
              .children(
                root &&
                  h.circle
                    .class("st-ring")
                    .attrs({ cx: fix(x), cy: String(y(note.string)), r: "18" }),
                h.circle.attrs({ cx: fix(x), cy: String(y(note.string)), r: "14" }),
                h.svgText
                  .attrs({
                    x: fix(x),
                    y: String(y(note.string)),
                    "text-anchor": "middle",
                    "dominant-baseline": "central",
                  })
                  .children(String(note.fret)),
                degree !== undefined &&
                  h.svgText
                    .class("st-degree")
                    .attrs({
                      x: fix(x),
                      y: String(degrees + row * ROW),
                      "text-anchor": "middle",
                      "dominant-baseline": "central",
                    })
                    .children(degree),
                approaches.has(`${moment.index}/${note.string}`) &&
                  h.svgText
                    .class("st-approach")
                    .attrs({
                      x: fix(x),
                      y: String(approachAt),
                      "text-anchor": "middle",
                      "dominant-baseline": "central",
                    })
                    .children(`→ ${approaches.get(`${moment.index}/${note.string}`)}`),
              );
          }),
        );
      }),
    );
};
