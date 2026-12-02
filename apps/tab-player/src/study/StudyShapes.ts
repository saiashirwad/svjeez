import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import type { Moment } from "./harmony.ts";
import { romanOf } from "./shapes.ts";
import type { Shape } from "./shapes.ts";

type H = Html.H<TabPlayerMessage>;

/** The room the tab keeps above its staff for the brackets, and what a numeral takes. */
const ROOM = 26;
const CHARACTER = 8;

/** The room above the staff for these shapes' brackets: none for a measure with no notes to play. */
export const bracketRoomOf = (shapes: ReadonlyArray<Shape>) => (shapes.length > 0 ? ROOM : 0);

const fix = (value: number) => String(Math.round(value * 10) / 10);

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
  const { beats, lines } = drawing.timeline;

  if (beats.length !== moments.length) {
    return h.div.class("study-shapes");
  }
  const atOf = (beat: number) => moments.findIndex(({ index }) => index === beat);
  // A shape that runs over the end of a line is a bracket on each line.
  const brackets = shapes.flatMap((shape, index) => {
    const [first, last] = [atOf(shape.beats.first), atOf(shape.beats.last)];
    const rows = new Set(beats.slice(first, last + 1).map(({ line }) => line));

    return [...rows].flatMap((row) => {
      const here = beats.slice(first, last + 1).filter(({ line }) => line === row);
      const top = lines[row]?.top;

      return here.length > 0 && top !== undefined
        ? [
            {
              shape,
              index,
              left: (here[0]?.x ?? 0) - 10,
              right: (here.at(-1)?.x ?? 0) + 10,
              top,
              row,
            },
          ]
        : [];
    });
  });

  return h.svg
    .class("study-shapes")
    .attrs({
      viewBox: `0 0 ${drawing.width} ${drawing.height}`,
      role: "group",
      "aria-label": "The hand's positions",
    })
    .children(
      brackets.map(({ shape, index, left, right, top, row }) => {
        const numeral = romanOf(shape.position);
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
