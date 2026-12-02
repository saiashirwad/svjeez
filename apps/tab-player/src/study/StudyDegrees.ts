import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import type { Moment } from "./harmony.ts";

type H = Html.H<TabPlayerMessage>;

/** The height of a row of degrees, and the space above the first. */
const ROW = 20;
const TOP = 6;
/** A group's bracket and label take this much, and a label's width a character takes, to see two overlap. */
const LEVEL = 34;
const CHARACTER = 6.6;

const fix = (value: number) => String(Math.round(value * 10) / 10);

/**
 * Under the staff, in its coordinates so each sits under its note: the note's degree over its chord, coloured by what
 * it does against it, highest note first. An approach note has a small arrow after it, and a run that spells a triad a
 * bracket under the degrees with what it implies. Clicking a degree picks its note.
 */
export const StudyDegrees = (
  h: H,
  options: {
    readonly drawing: Drawing;
    /** The measures' beats, in the drawing's order. */
    readonly moments: ReadonlyArray<Moment>;
    readonly picked: { readonly beat: number; readonly string: number } | null;
    /** Whether a note is lit by the chips, as "beat/string" (across the piece), and whether any are. */
    readonly lit: ReadonlySet<string>;
    /** Runs of the line that spell a triad: the beats they start and end on, and what they say. */
    readonly groups: ReadonlyArray<{
      readonly first: number;
      readonly last: number;
      readonly label: string;
    }>;
    /** The tone each approach note leads to, by "beat/string". */
    readonly approaches: ReadonlyMap<string, string>;
  },
) => {
  const { drawing, moments, picked, lit, groups, approaches } = options;
  const { beats } = drawing.timeline;

  if (beats.length !== moments.length) {
    return h.div.class("study-degrees");
  }
  const rows = Math.max(1, ...moments.map(({ notes }) => notes.length));
  const below = TOP + rows * ROW;
  const xOf = (beat: number) => beats[moments.findIndex(({ index }) => index === beat)]?.x ?? 0;
  // Each group goes on the first level whose last bracket ends before it begins.
  const ends: Array<number> = [];
  const placed = groups.map(({ first, last, label }) => {
    const left = xOf(first) - 12;
    const right = xOf(last) + 12;
    const middle = (left + right) / 2;
    const half = (label.length * CHARACTER) / 2;
    const reach = [Math.min(left, middle - half), Math.max(right, middle + half)] as const;
    const found = ends.findIndex((end) => end < reach[0] - 8);
    const level = found === -1 ? ends.length : found;
    ends[level] = reach[1];

    return { first, label, left, right, middle: Math.max(half + 4, middle), level };
  });
  const height = below + (placed.length > 0 ? 8 + ends.length * LEVEL : 0);
  const marked = lit.size > 0;

  return h.svg
    .class("study-degrees")
    .attrs({
      viewBox: `0 0 ${drawing.width} ${height}`,
      role: "img",
      "aria-label": "The degree of each note against its chord",
    })
    .children(
      moments.map((moment, at) =>
        h.g.key(`m${moment.index}`).children(
          moment.notes
            .toSorted((a, b) => a.note.string - b.note.string)
            .map(({ note, role, degree }, row) => {
              const x = beats[at]?.x ?? 0;
              const y = TOP + row * ROW + ROW / 2;
              const target = approaches.get(`${moment.index}/${note.string}`);
              const here = picked?.beat === moment.index && picked.string === note.string;
              const on = lit.has(`${moment.index}/${note.string}`);

              return h.g
                .key(`${note.string}`)
                .class(
                  "sd-note",
                  role,
                  degree === "R" && "root",
                  here && "picked",
                  on && "lit",
                  marked && !on && "dim",
                )
                .attr("role", "button")
                .on(
                  "click",
                  TabPlayerMessage.ClickedStudyNote({ beat: moment.index, string: note.string }),
                )
                .children(
                  h.rect.attrs({
                    x: fix(x - 16),
                    y: fix(y - ROW / 2),
                    width: "32",
                    height: String(ROW),
                  }),
                  h.svgText
                    .attrs({
                      x: fix(x),
                      y: fix(y),
                      "text-anchor": "middle",
                      "dominant-baseline": "central",
                    })
                    .children(degree ?? "·"),
                  target !== undefined &&
                    h.path.class("sd-approach").attrs({
                      d: `M${fix(x + 9 + (degree?.length ?? 1) * 3.4)} ${fix(y)}h7m-2.5 -2.5l2.5 2.5l-2.5 2.5`,
                    }),
                );
            }),
        ),
      ),
      placed.map(({ first, label, left, right, middle, level }) => {
        const line = below + 8 + level * LEVEL;

        return h.g
          .class("sd-triad")
          .key(`t${first}`)
          .children(
            h.path.attr(
              "d",
              `M${fix(left)} ${fix(line - 5)}V${fix(line)}H${fix(right)}V${fix(line - 5)}`,
            ),
            h.svgText
              .attrs({ x: fix(middle), y: fix(line + 15), "text-anchor": "middle" })
              .children(label),
          );
      }),
    );
};
