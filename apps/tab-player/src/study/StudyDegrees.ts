import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import { lineOf, triadGroups } from "./harmony.ts";
import type { Moment } from "./harmony.ts";

type H = Html.H<TabPlayerMessage>;

/** The space under the staff before the first row of degrees, a row's height, and a bracket's with its label. */
const GAP = 10;
const ROW = 18;
const LEVEL = 26;
/** What a character of a label takes, to see two labels overlap. */
const CHARACTER = 6.6;
/** Brackets stacked more deeply than this overflow the room the tab keeps for them. */
const LEVELS = 2;

/**
 * The room the tab keeps under its staff for these beats' degrees: a row for the most notes a beat has, and a level of
 * brackets for the triads the line spells, two at most.
 */
export const roomOf = (moments: ReadonlyArray<Moment>) =>
  GAP +
  Math.max(1, ...moments.map(({ notes }) => notes.length)) * ROW +
  Math.min(LEVELS, triadGroups(lineOf(moments)).length) * LEVEL;

const fix = (value: number) => String(Math.round(value * 10) / 10);

/**
 * Under the staff, in the drawing's coordinates so each sits right under its note: the note's degree over its chord, coloured by what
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
    /** The finger on each note by "beat/string", and which row under the notes to show: a guide-finger shift reads "–2". */
    readonly fingers: ReadonlyMap<string, { readonly finger: number; readonly guide: boolean }>;
    readonly dots: "degrees" | "fingers";
    /** How strongly a note reads: the current one, the ones of the current shape, the rest. */
    readonly tierOf: (beat: number, string: number) => "now" | "shape" | "rest";
  },
) => {
  const { drawing, moments, picked, lit, groups, approaches, fingers, dots, tierOf } = options;
  const { beats } = drawing.timeline;

  if (beats.length !== moments.length) {
    return h.div.class("study-degrees");
  }
  const rows = Math.max(1, ...moments.map(({ notes }) => notes.length));
  const { lines } = drawing.timeline;
  // Where the room under the staff starts, on the line a beat is on.
  const under = (beat: number) => (lines[beats[beat]?.line ?? 0]?.bottom ?? 0) + GAP;
  const xOf = (beat: number) => beats[moments.findIndex(({ index }) => index === beat)]?.x ?? 0;
  const atOf = (beat: number) => moments.findIndex(({ index }) => index === beat);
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

    return {
      first,
      label,
      left,
      right,
      middle: Math.max(half + 4, middle),
      level,
      y: under(atOf(first)) + rows * ROW + level * LEVEL,
    };
  });
  const marked = lit.size > 0;

  return h.svg
    .class("study-degrees")
    .attrs({
      viewBox: `0 0 ${drawing.width} ${drawing.height}`,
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
              const y = under(at) + row * ROW + ROW / 2;
              const finger = fingers.get(`${moment.index}/${note.string}`);
              const target = approaches.get(`${moment.index}/${note.string}`);
              const here = picked?.beat === moment.index && picked.string === note.string;
              const on = lit.has(`${moment.index}/${note.string}`);

              return h.g
                .key(`${note.string}`)
                .class(
                  "sd-note",
                  tierOf(moment.index, note.string),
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
                    .children(
                      dots === "fingers"
                        ? finger
                          ? `${finger.guide ? "–" : ""}${finger.finger}`
                          : "·"
                        : (degree ?? "·"),
                    ),
                  target !== undefined &&
                    h.path.class("sd-approach").attrs({
                      d: `M${fix(x + 9 + (degree?.length ?? 1) * 3.4)} ${fix(y)}h7m-2.5 -2.5l2.5 2.5l-2.5 2.5`,
                    }),
                );
            }),
        ),
      ),
      placed.map(({ first, label, left, right, middle, y }) =>
        h.g
          .class("sd-triad")
          .key(`t${first}`)
          .children(
            h.path.attr(
              "d",
              `M${fix(left)} ${fix(y + 1)}V${fix(y + 6)}H${fix(right)}V${fix(y + 1)}`,
            ),
            h.svgText
              .attrs({ x: fix(middle), y: fix(y + 19), "text-anchor": "middle" })
              .children(label),
          ),
      ),
    );
};
