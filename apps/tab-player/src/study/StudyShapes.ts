import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import { parse } from "@svjeez/tab";
import type { Timeline } from "@svjeez/tab";
import { Result } from "effect";
import type { Drawing } from "../queries/DrawTab.ts";
import { highlighters } from "../registry.ts";
import { momentsOf } from "./harmony.ts";
import type { Moment } from "./harmony.ts";
import { romanOf, shapesOf } from "./shapes.ts";
import type { Shape } from "./shapes.ts";

type H = Html.H<TabPlayerMessage>;

/** The room the tab keeps above its staff for the brackets, and what a numeral takes. */
const ROOM = 26;
const CHARACTER = 8;

/** The room above the staff for these shapes' brackets: none for a measure with no notes to play. */
export const bracketRoomOf = (shapes: ReadonlyArray<Shape>) => (shapes.length > 0 ? ROOM : 0);

/** The room above the staff the Positions layer needs, when a layer of the page draws them. */
export const positionsRoomOf = (layers: ReadonlyArray<{ readonly id: string }>) =>
  layers.some(({ id }) => highlighters.find((each) => each.id === id)?.overlay === "positions")
    ? ROOM
    : 0;

const fix = (value: number) => String(Math.round(value * 10) / 10);

/** One bracket: a shape's first to last note on one line of the drawing, in its coordinates, with the staff's top under it. */
export interface Bracket {
  readonly index: number;
  readonly row: number;
  readonly numeral: string;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

/** Where each shape's bracket goes over the beats' drawing: a shape that runs over the end of a line is a bracket on each. */
export const bracketsOf = (
  timeline: Timeline,
  moments: ReadonlyArray<Moment>,
  shapes: ReadonlyArray<Shape>,
): ReadonlyArray<Bracket> => {
  const { beats, lines } = timeline;
  const base = moments[0]?.index ?? 0;

  return shapes.flatMap((shape, index) => {
    const span = beats.slice(shape.beats.first - base, shape.beats.last - base + 1);

    return [...new Set(span.map(({ line }) => line))].flatMap((row) => {
      const here = span.filter(({ line }) => line === row);
      const top = lines[row]?.top;

      return here.length > 0 && top !== undefined
        ? [
            {
              index,
              row,
              numeral: romanOf(shape.position),
              // Clear of the measure number at the line's start.
              left: Math.max((here[0]?.x ?? 0) - 10, (lines[row]?.left ?? 0) + 18),
              right: (here.at(-1)?.x ?? 0) + 10,
              top,
            },
          ]
        : [];
    });
  });
};

/**
 * The brackets of a whole piece's score for the Positions layer: each measure's hand shapes, as they fall in the drawing.
 * Empty when the score doesn't parse.
 */
export const positionsOf = (score: string, tuning: ReadonlyArray<string>, timeline: Timeline) =>
  Result.match(
    Result.try(() => momentsOf(parse(score), tuning)),
    {
      onFailure: () => [],
      onSuccess: (moments) =>
        moments.length === timeline.beats.length
          ? bracketsOf(
              timeline,
              moments,
              Array.from({ length: (moments.at(-1)?.measure ?? -1) + 1 }, (_, measure) =>
                shapesOf(
                  moments.filter((each) => each.measure === measure).flatMap(({ notes }) => notes),
                ),
              ).flat(),
            )
          : [],
    },
  );

/**
 * Over the staff, in the drawing's coordinates: a bracket for each hand shape from its first note to its last, reading
 * "V ———┐" with the position's numeral. The one now is firm. Hovering a bracket lights its shape on the neck and the
 * tab; clicking pins it.
 */
export const StudyShapes = (
  h: H,
  options: {
    readonly drawing: Drawing;
    /** The measures' beats, in the drawing's order. */
    readonly moments: ReadonlyArray<Moment>;
    readonly shapes: ReadonlyArray<Shape>;
    /** The shape lit now, and whether it is pinned. */
    readonly current: number;
    readonly pinned: boolean;
  },
) => {
  const { drawing, moments, shapes, current, pinned } = options;
  if (drawing.timeline.beats.length !== moments.length) {
    return h.div.class("study-shapes");
  }
  const brackets = bracketsOf(drawing.timeline, moments, shapes);

  return h.svg
    .class("study-shapes")
    .attrs({
      viewBox: `0 0 ${drawing.width} ${drawing.height}`,
      role: "group",
      "aria-label": "The hand's positions",
    })
    .children(
      brackets.map(({ numeral, index, left, right, top, row }) => {
        const text = numeral.length * CHARACTER;
        const y = top - ROOM / 2 - 2;
        const end = Math.max(right, left + text + 12);

        return h.g
          .class(
            "sh-bracket",
            index === current && "current",
            index === current && pinned && "pinned",
          )
          .key(`${index}/${row}`)
          .attrs({ role: "button", "aria-label": `Position ${numeral}` })
          .on("mouseenter", TabPlayerMessage.HoveredStudyShape({ shape: index }))
          .on("mouseleave", TabPlayerMessage.HoveredStudyShape({ shape: null }))
          .on("click", TabPlayerMessage.ClickedStudyShape({ shape: index }))
          .children(
            h.rect.attrs({
              x: fix(left),
              y: fix(top - ROOM),
              width: fix(end - left),
              height: String(ROOM),
            }),
            h.svgText
              .attrs({ x: fix(left), y: fix(y), "dominant-baseline": "central" })
              .children(numeral),
            h.path.attrs({ d: `M${fix(left + text + 4)} ${fix(y)}H${fix(end)}V${fix(y + 6)}` }),
          );
      }),
    );
};
