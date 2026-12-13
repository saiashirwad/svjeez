import type { Html } from "@effect/ui/html";
import type { Fretted } from "@svjeez/tab";
import { TabPlayerMessage } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import type { Moment, Played, Spot } from "./harmony.ts";
import { StudyDiagrams } from "./StudyDiagrams.ts";
import { romanOf } from "./shapes.ts";
import type { Shape } from "./shapes.ts";

type H = Html.H<TabPlayerMessage>;

/**
 * The neck's drawing: the frets shown, first to last, its size, a cell a fret wide and the strings' labels in the margin.
 * The study view shows frets 2 to 12 across 1100; the sidebar a window of six around the hand, across its own width.
 */
const FULL = { first: 2, last: 12, width: 1100, nut: 56, top: 20, gap: 50, radius: 14 };
const COMPACT = { nut: 28, top: 14, gap: 24, radius: 10 };

const geometryOf = (
  window: { readonly first: number; readonly last: number; readonly width: number } | undefined,
) => {
  const base = window ? { ...COMPACT, ...window } : FULL;

  return { ...base, cell: (base.width - base.nut - 8) / (base.last - base.first + 1) };
};
const TIERS = ["now", "shape", "rest"] as const;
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
    /** The finger on each note by "beat/string", and whether the dots show it or the degree; the sidebar's neck has none. */
    readonly fingers?: ReadonlyMap<string, { readonly finger: number; readonly guide: boolean }>;
    readonly dots: "degrees" | "fingers";
    readonly current: number;
    /** Whether the neck is shown, or the shapes as diagrams, and every note of the measures for them. */
    readonly view: "neck" | "shapes";
    readonly played: ReadonlyArray<Played>;
    /** How strongly a note reads: the current one, the ones of the current shape, the rest. */
    readonly tierOf: (beat: number, string: number) => "now" | "shape" | "rest";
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
    /** The sidebar's form: only these frets, in a drawing as wide as the sidebar, with no choice of the shapes view. */
    readonly window?: {
      readonly first: number;
      readonly last: number;
      /** The drawing's width: the sidebar's less its padding, so it is drawn at its own size. */
      readonly width: number;
    };
    /** The first shape of the measure after, drawn dashed when it lies in the window. */
    readonly upcoming?: Shape | undefined;
  },
) => {
  const geo = geometryOf(options.window);
  const {
    moments,
    shapes,
    view,
    played,
    tierOf,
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
    upcoming,
  } = options;
  const compact = options.window !== undefined;
  const bottom = geo.top + (tuning.length - 1) * geo.gap;
  const x = (fret: number) => geo.nut + (fret - geo.first + 0.5) * geo.cell;
  const y = (string: number) => geo.top + (string - 1) * geo.gap;
  // One dot a place: the picked note's, else a lit one's, else the first.
  const spots = new Map<
    string,
    {
      readonly beat: number;
      readonly note: Moment["notes"][number];
      readonly here: boolean;
      readonly lit: boolean;
      readonly playing: boolean;
      readonly tier: "now" | "shape" | "rest";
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
        tier: tierOf(moment.index, string),
      };
      const kept = spots.get(key);

      if (typeof fret === "number" && fret >= geo.first && fret <= geo.last) {
        spots.set(
          key,
          kept
            ? {
                ...kept,
                here: kept.here || found.here,
                lit: kept.lit || found.lit,
                playing: kept.playing || found.playing,
                tier: TIERS.indexOf(kept.tier) < TIERS.indexOf(found.tier) ? kept.tier : found.tier,
              }
            : found,
        );
      }
    }
  }
  // Each shape's position is a thin bracket along the fret numbers: the four frets it covers, and its numeral.
  const spans = [...shapes, ...(upcoming ? [upcoming] : [])].flatMap((shape, index) => {
    const [first, last] = [
      Math.max(geo.first, Math.min(shape.position, shape.frets.min)),
      Math.min(geo.last, Math.max(shape.position + 3, shape.frets.max)),
    ];

    return (index === current || index === next || index === shapes.length) && first <= last
      ? [
          {
            shape,
            index,
            left: geo.nut + (first - geo.first) * geo.cell + 4,
            right: geo.nut + (last - geo.first + 1) * geo.cell - 4,
          },
        ]
      : [];
  });
  const arrow = guide && {
    x1: x(guide.from.fret),
    y1: y(guide.from.string),
    x2: x(guide.to.fret),
    y2: y(guide.to.string),
  };
  const length = arrow ? Math.hypot(arrow.x2 - arrow.x1, arrow.y2 - arrow.y1) : 0;
  const [ux, uy] =
    arrow && length > 0 ? [(arrow.x2 - arrow.x1) / length, (arrow.y2 - arrow.y1) / length] : [0, 0];

  return h.section.class("study-fretboard", compact && "compact").children(
    // The sidebar's neck has no choice of dots or of view: it is a reading of the measure, not the study view.
    !compact &&
      h.div.class("fb-tools").children(
        view === "neck" &&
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
        h.div
          .class("seg")
          .attrs({ role: "group", "aria-label": "Neck or shapes" })
          .children(
            (["neck", "shapes"] as const).map((each) =>
              h.button
                .class("seg-item")
                .key(each)
                .attrs({ type: "button", "aria-pressed": String(each === view) })
                .on("click", TabPlayerMessage.ChangedStudyView({ view: each }))
                .children(each === "neck" ? "Neck" : "Shapes"),
            ),
          ),
      ),
    view === "shapes" && !compact
      ? StudyDiagrams(h, {
          played,
          shapes,
          current,
          tierOf,
          playing,
          chord,
          strings: tuning.length,
        })
      : h.svg
          .attrs({
            preserveAspectRatio: "xMidYMid meet",
            viewBox: `0 0 ${geo.width} ${bottom + (compact ? 64 : 52)}`,
            role: "img",
            "aria-label": `The measure's notes on the neck, frets ${geo.first} to ${geo.last}`,
          })
          .children(
            spans.map(({ shape, index, left, right }) => {
              const base = bottom + 44;
              const middle = (left + right) / 2;

              return h.g
                .key(`b${index}`)
                .class("fb-span", index === current ? "current" : "next")
                .children(
                  h.path.attrs({
                    d: compact
                      ? `M${fix(left)} ${fix(base - 5)}V${fix(base)}H${fix(right)}V${fix(base - 5)}`
                      : `M${fix(left)} ${fix(base - 5)}V${fix(base)}H${fix(middle - 14)}M${fix(middle + 14)} ${fix(base)}H${fix(right)}V${fix(base - 5)}`,
                  }),
                  h.svgText
                    .attrs({
                      x: fix(middle),
                      y: fix(compact ? base + 12 : base),
                      "text-anchor": "middle",
                      "dominant-baseline": "central",
                    })
                    .children(romanOf(shape.position)),
                );
            }),
            // The position marks are small and faint along the bottom edge, clear of the strings and the scale.
            MARKS.filter((fret) => fret >= geo.first && fret <= geo.last).flatMap((fret) =>
              (fret === 12 ? [-5, 5] : [0]).map((shift) =>
                h.circle
                  .class("fb-inlay")
                  .key(`i${fret}/${shift}`)
                  .attrs({ cx: fix(x(fret) + shift), cy: String(bottom + 14), r: "2.5" }),
              ),
            ),
            Array.from({ length: geo.last - geo.first + 2 }, (_, at) =>
              h.line
                .class("fb-fret")
                .key(`f${at}`)
                .attrs({
                  x1: fix(geo.nut + at * geo.cell),
                  x2: fix(geo.nut + at * geo.cell),
                  y1: String(geo.top),
                  y2: String(bottom),
                }),
            ),
            tuning.map((name, at) =>
              h.g.key(`s${at}`).children(
                h.line.class("fb-string").attrs({
                  x1: String(geo.nut),
                  x2: String(geo.width - (compact ? 8 : 24)),
                  y1: String(y(at + 1)),
                  y2: String(y(at + 1)),
                }),
                h.svgText
                  .class("fb-label")
                  .attrs({
                    x: String(geo.nut - 14),
                    y: String(y(at + 1)),
                    "text-anchor": "middle",
                    "dominant-baseline": "central",
                  })
                  .children(name),
              ),
            ),
            Array.from({ length: geo.last - geo.first + 1 }, (_, at) =>
              h.svgText
                .class("fb-label", "fret")
                .key(`n${at}`)
                .attrs({
                  x: fix(x(geo.first + at)),
                  y: String(bottom + 32),
                  "text-anchor": "middle",
                })
                .children(String(geo.first + at)),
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
            alternatives
              .filter(({ fret }) => fret >= geo.first && fret <= geo.last)
              .map(({ string, fret }) =>
                h.circle
                  .class("fb-alternative", spot?.string === string && spot.fret === fret && "hover")
                  .key(`a${string}/${fret}`)
                  .attrs({ cx: fix(x(fret)), cy: String(y(string)), r: String(geo.radius + 3) }),
              ),
            [...spots.entries()].map(
              ([key, { beat, note, here, lit: on, playing: sounding, tier }]) =>
                h.g
                  .key(key)
                  .class(
                    "fb-note",
                    tier,
                    note.role,
                    note.degree === "R" && "root",
                    here && "picked",
                    on && "lit",
                    marked && !on && "dim",
                    note.chord?.name !== chord && "other",
                    sounding && "playing",
                  )
                  .attr("role", "button")
                  .on(
                    "click",
                    TabPlayerMessage.ClickedStudyNote({ beat, string: note.note.string }),
                  )
                  .children(
                    note.degree === "R" &&
                      h.circle.class("fb-ring").attrs({
                        cx: fix(x(Number(note.note.fret))),
                        cy: String(y(note.note.string)),
                        r: String(geo.radius + 4),
                      }),
                    h.circle.class("fb-dot").attrs({
                      cx: fix(x(Number(note.note.fret))),
                      cy: String(y(note.note.string)),
                      r: String(geo.radius),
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
                          ? String(fingers?.get(`${beat}/${note.note.string}`)?.finger ?? "")
                          : (note.degree ?? String(note.note.fret)),
                      ),
                  ),
            ),
            guide &&
              arrow &&
              [guide.from, guide.to].every(({ fret }) => fret >= geo.first && fret <= geo.last) &&
              h.g.class("fb-guide").children(
                h.line.attrs({
                  x1: fix(arrow.x1 + ux * (geo.radius + 3)),
                  y1: fix(arrow.y1 + uy * (geo.radius + 3)),
                  x2: fix(arrow.x2 - ux * (geo.radius + 5)),
                  y2: fix(arrow.y2 - uy * (geo.radius + 5)),
                }),
                h.path.attrs({
                  d: `M${fix(arrow.x2 - ux * (geo.radius + 3))} ${fix(arrow.y2 - uy * (geo.radius + 3))}l${fix(-ux * 9 + uy * 5)} ${fix(-uy * 9 - ux * 5)}m${fix(ux * 9 - uy * 5)} ${fix(uy * 9 + ux * 5)}l${fix(-ux * 9 - uy * 5)} ${fix(-uy * 9 + ux * 5)}`,
                }),
                [
                  { at: guide.from, name: guide.fromName },
                  { at: guide.to, name: guide.toName },
                ].map(({ at, name }) =>
                  h.g.key(name).children(
                    h.circle.attrs({
                      cx: fix(x(at.fret)),
                      cy: String(y(at.string)),
                      r: String(geo.radius),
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
