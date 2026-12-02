import type { Html } from "@effect/ui/html";
import type { Fretted } from "@svjeez/tab";
import { TabPlayerMessage } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import type { Moment, Spot } from "./harmony.ts";
import { romanOf } from "./shapes.ts";
import type { Shape } from "./shapes.ts";

type H = Html.H<TabPlayerMessage>;

/** The frets shown, first to last, and the drawing's size: a cell a fret wide, the strings' labels in the margin. */
const FIRST = 2;
const LAST = 12;
const WIDTH = 1100;
const NUT = 56;
const CELL = (WIDTH - NUT - 24) / (LAST - FIRST + 1);
const TOP = 20;
const GAP = 50;
const RADIUS = 14;
const MARKS = [3, 5, 7, 9, 12];

const fix = (value: number) => String(Math.round(value * 10) / 10);

/**
 * The neck from fret 2 to 12, strings named by the tuning, with the measure's notes on it: dots labelled by degree and
 * coloured by function, roots ringed. Behind them each hand shape is a soft box over the frets and strings it uses, with
 * its position's numeral; the one playing (or picked) is firm, the others faint, and the next one is dashed. The notes of the degrees marked are lit and the rest step back; the note
 * playing pulses and the one picked glows with its other places dashed. The chosen scale is faint dots across the
 * neck, and a guide tone hovered is an arrow to where it goes.
 */
export const StudyFretboard = (
  h: H,
  options: {
    readonly moments: ReadonlyArray<Moment>;
    /** The hand shapes of the measures, the one now (by playback, else the picked note) and the one next in playback. */
    readonly shapes: ReadonlyArray<Shape>;
    /** The finger on each note by "beat/string", and whether the dots show it or the degree. */
    readonly fingers: ReadonlyMap<string, { readonly finger: number; readonly guide: boolean }>;
    readonly dots: "degrees" | "fingers";
    readonly current: number;
    readonly next: number | undefined;
    readonly tuning: ReadonlyArray<string>;
    readonly picked: { readonly beat: number; readonly string: number } | null;
    /** The notes lit by the degrees marked, as "beat/string", and whether any degree is marked. */
    readonly lit: ReadonlySet<string>;
    readonly marked: boolean;
    /** The chord shown: notes of another chord of the measures step back. */
    readonly chord: string | undefined;
    /** The chosen scale's places and the root's. */
    readonly scale: ReadonlyArray<Spot>;
    readonly scaleRoot: number | undefined;
    /** The beat playing, across the piece. */
    readonly playing: number | null;
    /** Other places for the picked note. */
    readonly alternatives: ReadonlyArray<Fretted>;
    /** The other place hovered in the note panel. */
    readonly spot: Fretted | null;
    /** The guide tone hovered: where it is, where it goes and what they are called. */
    readonly guide:
      | {
          readonly from: Spot;
          readonly to: Spot;
          readonly fromName: string;
          readonly toName: string;
        }
      | undefined;
  },
) => {
  const {
    moments,
    shapes,
    fingers,
    dots,
    current,
    next,
    tuning,
    picked,
    lit,
    marked,
    chord,
    scale,
    scaleRoot,
    playing,
    alternatives,
    spot,
    guide,
  } = options;
  const bottom = TOP + (tuning.length - 1) * GAP;
  const x = (fret: number) => NUT + (fret - FIRST + 0.5) * CELL;
  const y = (string: number) => TOP + (string - 1) * GAP;
  // One dot a place: the picked note's, else a lit one's, else the first.
  const spots = new Map<
    string,
    {
      readonly beat: number;
      readonly note: Moment["notes"][number];
      readonly here: boolean;
      readonly lit: boolean;
      readonly playing: boolean;
    }
  >();

  for (const moment of moments) {
    for (const note of moment.notes) {
      const { fret, string } = note.note;
      const key = `${string}/${fret}`;
      const found = {
        beat: moment.index,
        note,
        here: picked?.beat === moment.index && picked.string === string,
        lit: lit.has(`${moment.index}/${string}`),
        playing: playing === moment.index,
      };
      const kept = spots.get(key);

      if (typeof fret === "number" && fret >= FIRST && fret <= LAST) {
        spots.set(
          key,
          kept
            ? {
                ...kept,
                here: kept.here || found.here,
                lit: kept.lit || found.lit,
                playing: kept.playing || found.playing,
              }
            : found,
        );
      }
    }
  }
  // Each shape's box: the four frets of its position and the strings it uses. Boxes that overlap in frets step inward.
  const boxes: Array<{ shape: Shape; index: number; level: number; left: number; right: number }> =
    [];

  for (const [index, shape] of shapes.entries()) {
    // The four frets of its position, and the stretch past them.
    const [first, last] = [
      Math.min(shape.position, shape.frets.min),
      Math.max(shape.position + 3, shape.frets.max),
    ];
    const left = NUT + (Math.max(first, FIRST) - FIRST) * CELL;
    const right = NUT + (Math.min(last, LAST) - FIRST + 1) * CELL;
    const level = [0, 1, 2].find(
      (each) => !boxes.some((box) => box.level === each && box.left < right && left < box.right),
    );

    if (last >= FIRST && first <= LAST) {
      boxes.push({ shape, index, level: level ?? 0, left, right });
    }
  }
  const arrow = guide && {
    x1: x(guide.from.fret),
    y1: y(guide.from.string),
    x2: x(guide.to.fret),
    y2: y(guide.to.string),
  };
  const length = arrow ? Math.hypot(arrow.x2 - arrow.x1, arrow.y2 - arrow.y1) : 0;
  const [ux, uy] =
    arrow && length > 0 ? [(arrow.x2 - arrow.x1) / length, (arrow.y2 - arrow.y1) / length] : [0, 0];

  return h.section.class("study-fretboard").children(
    h.div.class("fb-tools").children(
      h.div
        .class("seg")
        .attrs({ role: "group", "aria-label": "What the dots say" })
        .children(
          (["degrees", "fingers"] as const).map((each) =>
            h.button
              .class("seg-item")
              .key(each)
              .attrs({ type: "button", "aria-pressed": String(each === dots) })
              .on("click", TabPlayerMessage.ChangedStudyDots({ dots: each }))
              .children(each === "degrees" ? "Degrees" : "Fingers"),
          ),
        ),
    ),
    h.svg
      .attrs({
        preserveAspectRatio: "xMidYMid meet",
        viewBox: `0 0 ${WIDTH} ${bottom + 40}`,
        role: "img",
        "aria-label": "The measure's notes on the neck, frets 2 to 12",
      })
      .children(
        boxes.map(({ shape, index, level, left, right }) => {
          const pad = 30 - level * 5;
          const top = Math.max(2, y(shape.strings.min) - pad);
          const inset = 3 + level * 4;

          return h.g
            .key(`b${index}`)
            .class("fb-shape", index === current && "current", index === next && "next")
            .children(
              h.rect.attrs({
                x: fix(left + inset),
                y: fix(top),
                width: fix(right - left - 2 * inset),
                height: fix(y(shape.strings.max) + pad - top),
                rx: "12",
              }),
              h.svgText
                .attrs({ x: fix(left + inset + 10), y: fix(top + 15) })
                .children(romanOf(shape.position)),
            );
        }),
        // The position marks are small and faint along the bottom edge, clear of the strings and the scale.
        MARKS.flatMap((fret) =>
          (fret === 12 ? [-5, 5] : [0]).map((shift) =>
            h.circle
              .class("fb-inlay")
              .key(`i${fret}/${shift}`)
              .attrs({ cx: fix(x(fret) + shift), cy: String(bottom + 14), r: "2.5" }),
          ),
        ),
        Array.from({ length: LAST - FIRST + 2 }, (_, at) =>
          h.line
            .class("fb-fret")
            .key(`f${at}`)
            .attrs({
              x1: fix(NUT + at * CELL),
              x2: fix(NUT + at * CELL),
              y1: String(TOP),
              y2: String(bottom),
            }),
        ),
        tuning.map((name, at) =>
          h.g.key(`s${at}`).children(
            h.line.class("fb-string").attrs({
              x1: String(NUT),
              x2: String(WIDTH - 24),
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
            .class("fb-label", "fret")
            .key(`n${at}`)
            .attrs({ x: fix(x(FIRST + at)), y: String(bottom + 32), "text-anchor": "middle" })
            .children(String(FIRST + at)),
        ),
        // A ghost never shows through a note on its place.
        scale
          .filter(({ string, fret }) => !spots.has(`${string}/${fret}`))
          .map(({ string, fret, pitch }) =>
            h.circle
              .class("fb-ghost", pitch % 12 === scaleRoot && "root")
              .key(`g${string}/${fret}`)
              .attrs({
                cx: fix(x(fret)),
                cy: String(y(string)),
                r: pitch % 12 === scaleRoot ? "6" : "4.5",
              }),
          ),
        alternatives.map(({ string, fret }) =>
          h.circle
            .class("fb-alternative", spot?.string === string && spot.fret === fret && "hover")
            .key(`a${string}/${fret}`)
            .attrs({ cx: fix(x(fret)), cy: String(y(string)), r: String(RADIUS + 3) }),
        ),
        [...spots.entries()].map(([key, { beat, note, here, lit: on, playing: sounding }]) =>
          h.g
            .key(key)
            .class(
              "fb-note",
              note.role,
              note.degree === "R" && "root",
              here && "picked",
              on && "lit",
              marked && !on && "dim",
              note.chord?.name !== chord && "other",
              sounding && "playing",
            )
            .attr("role", "button")
            .on("click", TabPlayerMessage.ClickedStudyNote({ beat, string: note.note.string }))
            .children(
              note.degree === "R" &&
                h.circle.class("fb-ring").attrs({
                  cx: fix(x(Number(note.note.fret))),
                  cy: String(y(note.note.string)),
                  r: String(RADIUS + 4),
                }),
              h.circle.class("fb-dot").attrs({
                cx: fix(x(Number(note.note.fret))),
                cy: String(y(note.note.string)),
                r: String(RADIUS),
              }),
              h.svgText
                .attrs({
                  x: fix(x(Number(note.note.fret))),
                  y: String(y(note.note.string)),
                  "text-anchor": "middle",
                  "dominant-baseline": "central",
                })
                .children(
                  dots === "fingers"
                    ? String(fingers.get(`${beat}/${note.note.string}`)?.finger ?? "")
                    : (note.degree ?? String(note.note.fret)),
                ),
            ),
        ),
        guide &&
          arrow &&
          h.g.class("fb-guide").children(
            h.line.attrs({
              x1: fix(arrow.x1 + ux * (RADIUS + 3)),
              y1: fix(arrow.y1 + uy * (RADIUS + 3)),
              x2: fix(arrow.x2 - ux * (RADIUS + 5)),
              y2: fix(arrow.y2 - uy * (RADIUS + 5)),
            }),
            h.path.attrs({
              d: `M${fix(arrow.x2 - ux * (RADIUS + 3))} ${fix(arrow.y2 - uy * (RADIUS + 3))}l${fix(-ux * 9 + uy * 5)} ${fix(-uy * 9 - ux * 5)}m${fix(ux * 9 - uy * 5)} ${fix(uy * 9 + ux * 5)}l${fix(-ux * 9 - uy * 5)} ${fix(-uy * 9 + ux * 5)}`,
            }),
            [
              { at: guide.from, name: guide.fromName },
              { at: guide.to, name: guide.toName },
            ].map(({ at, name }) =>
              h.g.key(name).children(
                h.circle.attrs({
                  cx: fix(x(at.fret)),
                  cy: String(y(at.string)),
                  r: String(RADIUS),
                }),
                h.svgText
                  .attrs({
                    x: fix(x(at.fret)),
                    y: String(y(at.string)),
                    "text-anchor": "middle",
                    "dominant-baseline": "central",
                  })
                  .children(chordText(name)),
              ),
            ),
          ),
      ),
  );
};
