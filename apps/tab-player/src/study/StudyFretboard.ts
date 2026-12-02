import type { Html } from "@effect/ui/html";
import type { TabPlayerMessage } from "../app/state.ts";
import type { Moment } from "./harmony.ts";

type H = Html.H<TabPlayerMessage>;

/** The frets shown, first to last. */
const FIRST = 2;
const LAST = 12;
const CELL = 70;
const NUT = 56;
const TOP = 22;
const GAP = 30;
const MARKS = [3, 5, 7, 9];

const fix = (value: number) => String(Math.round(value * 10) / 10);

/**
 * The neck from fret 2 to 12 with the strings named by the tuning, and the measures' notes on it: coloured by function,
 * labelled by degree, roots ringed. The picked note glows. Notes off this stretch are counted rather than shown.
 */
export const StudyFretboard = (
  h: H,
  options: {
    readonly moments: ReadonlyArray<Moment>;
    readonly tuning: ReadonlyArray<string>;
    readonly picked: { readonly beat: number; readonly string: number } | null;
  },
) => {
  const { moments, tuning, picked } = options;
  const played = moments.flatMap((moment) =>
    moment.notes.map((each) => ({
      ...each,
      here: picked?.beat === moment.index && picked.string === each.note.string,
    })),
  );
  // One dot a place, the picked one over the rest.
  const spots = new Map<string, (typeof played)[number]>();

  for (const each of played) {
    const { fret, string } = each.note;
    const key = `${string}/${fret}`;

    if (
      typeof fret === "number" &&
      fret >= FIRST &&
      fret <= LAST &&
      (each.here || !spots.get(key)?.here)
    ) {
      spots.set(key, each);
    }
  }
  const off = played.filter(
    ({ note }) => typeof note.fret !== "number" || note.fret < FIRST || note.fret > LAST,
  ).length;
  const bottom = TOP + (tuning.length - 1) * GAP;
  const width = NUT + (LAST - FIRST + 1) * CELL + 8;
  const x = (fret: number) => NUT + (fret - FIRST + 0.5) * CELL;
  const y = (string: number) => TOP + (string - 1) * GAP;

  return h.section.class("study-fretboard").children(
    h.svg
      .attrs({
        viewBox: `0 0 ${width} ${bottom + TOP + 18}`,
        role: "img",
        "aria-label": "The measure's notes on the neck, frets 2 to 12",
      })
      .children(
        MARKS.map((fret) =>
          h.circle
            .class("fb-inlay")
            .key(`i${fret}`)
            .attrs({ cx: fix(x(fret)), cy: fix((TOP + bottom) / 2), r: "5" }),
        ),
        [0.3, 0.7].map((share) =>
          h.circle
            .class("fb-inlay")
            .key(`d${share}`)
            .attrs({ cx: fix(x(12)), cy: fix(TOP + (bottom - TOP) * share), r: "5" }),
        ),
        Array.from({ length: LAST - FIRST + 2 }, (_, at) =>
          h.line
            .class(at === 0 ? "fb-nut" : "fb-fret")
            .key(`f${at}`)
            .attrs({
              x1: String(NUT + at * CELL),
              x2: String(NUT + at * CELL),
              y1: String(TOP),
              y2: String(bottom),
            }),
        ),
        tuning.map((name, at) =>
          h.g.key(`s${at}`).children(
            h.line.class("fb-string").attrs({
              x1: String(NUT),
              x2: String(NUT + (LAST - FIRST + 1) * CELL),
              y1: String(y(at + 1)),
              y2: String(y(at + 1)),
            }),
            h.svgText
              .class("fb-label")
              .attrs({
                x: String(NUT - 14),
                y: String(y(at + 1)),
                "text-anchor": "middle",
                "dominant-baseline": "central",
              })
              .children(name),
          ),
        ),
        Array.from({ length: LAST - FIRST + 1 }, (_, at) =>
          h.svgText
            .class("fb-label")
            .key(`n${at}`)
            .attrs({ x: fix(x(FIRST + at)), y: String(bottom + 18), "text-anchor": "middle" })
            .children(String(FIRST + at)),
        ),
        [...spots.values()].map(({ note, role, degree, here }) =>
          h.g
            .key(`${note.string}/${note.fret}`)
            .class("st-note", "fb-note", role, degree === "R" && "root", here && "picked")
            .children(
              degree === "R" &&
                h.circle
                  .class("st-ring")
                  .attrs({ cx: fix(x(Number(note.fret))), cy: String(y(note.string)), r: "14" }),
              h.circle.attrs({
                cx: fix(x(Number(note.fret))),
                cy: String(y(note.string)),
                r: "11",
              }),
              h.svgText
                .attrs({
                  x: fix(x(Number(note.fret))),
                  y: String(y(note.string)),
                  "text-anchor": "middle",
                  "dominant-baseline": "central",
                })
                .children(degree ?? String(note.fret)),
            ),
        ),
      ),
    off > 0 &&
      h.p
        .class("muted", "fb-off")
        .children(`${off} note${off === 1 ? "" : "s"} outside frets 2 to 12`),
  );
};
