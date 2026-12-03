import { beatNear } from "@svjeez/tab";
import type { Timeline } from "@svjeez/tab";
import { Schema } from "effect";

/** A note of a drawing marked over it: lit by a degree chip, the one picked, or one of a hand shape. */
export const NoteMark = Schema.Struct({
  /** The beat's number in the drawing, from 0. */
  beat: Schema.Int,
  string: Schema.Int,
  kind: Schema.Literals(["lit", "picked", "shape"]),
  /** A CSS color. */
  color: Schema.String,
});
export type NoteMark = typeof NoteMark.Type;

/** A note of a drawing: the beat's number in it and its string. */
export interface NoteAt {
  readonly beat: number;
  readonly string: number;
}

const SVG = "http://www.w3.org/2000/svg";

/** Where a string sits on a line of the drawing, and how far apart strings are. */
export const stringAt = (
  line: { readonly top: number; readonly bottom: number },
  string: number,
  strings: number,
) => {
  const gap = (line.bottom - line.top) / Math.max(1, strings - 1);

  return { y: line.top + (string - 1) * gap, gap };
};

/** The note under a point of the drawing: the beat nearest it, then the string, when it is close enough to mean it. */
export const noteNear = (
  timeline: Timeline,
  strings: number,
  at: readonly [number, number],
): NoteAt | undefined => {
  const beat = beatNear(timeline, at);
  const line = beat && timeline.lines[beat.line];

  if (!beat || !line) {
    return undefined;
  }
  const found = beat.notes
    .map(({ string }) => {
      const { y, gap } = stringAt(line, string, strings);

      return { string, gap, away: Math.abs(y - at[1]) };
    })
    .toSorted((a, b) => a.away - b.away)[0];

  return found && found.away <= found.gap * 0.6 && Math.abs(beat.x - at[0]) <= found.gap
    ? { beat: beat.index, string: found.string }
    : undefined;
};

/** Rings over the marked notes, in `layer`: a soft fill and an outline in the mark's colour, the picked note's firmer. */
export const drawMarks = (
  layer: SVGElement,
  timeline: Timeline,
  strings: number,
  marks: ReadonlyArray<NoteMark>,
) => {
  layer.replaceChildren();

  for (const mark of marks) {
    const beat = timeline.beats[mark.beat];
    const line = beat && timeline.lines[beat.line];

    if (!beat || !line) {
      continue;
    }
    const { y, gap } = stringAt(line, mark.string, strings);
    const ring = document.createElementNS(SVG, "circle");

    ring.setAttribute("cx", String(beat.x));
    ring.setAttribute("cy", String(y));
    ring.setAttribute("r", String(gap * (mark.kind === "picked" ? 0.62 : 0.55)));
    ring.style.fill = mark.color;
    ring.style.fillOpacity =
      mark.kind === "picked" ? "0.16" : mark.kind === "shape" ? "0.12" : "0.2";
    ring.style.stroke = mark.color;
    if (mark.kind === "shape") {
      ring.style.strokeOpacity = "0.45";
    }
    ring.style.strokeWidth = mark.kind === "picked" ? "2" : "1.25";
    ring.classList.add("staff-mark", mark.kind);
    layer.append(ring);
  }
};
