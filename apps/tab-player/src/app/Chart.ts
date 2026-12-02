import type { Html } from "@effect/ui/html";
import { tuningNames } from "../../model/fret.ts";
import type { Piece } from "../../model/piece.ts";
import { TUNINGS, words } from "../doc/score.ts";

/**
 * The head of the chart, as a lead sheet has it: the title, then the key, the tempo and the tuning on one line. It
 * starts where the staff does, `left` pixels in, once the tab is drawn.
 */
export const Chart = <M>(h: Html.H<M>, piece: Piece, left: number | undefined) => {
  const key = piece.measures.flatMap((measure) => measure.keys)[0]?.key;
  const names = tuningNames(piece.tuning);
  const tuning =
    TUNINGS.find((each) => words(each.notes).join(" ") === names.join(" "))?.name ??
    names.join(" ");
  // "F#m" reads "F♯ minor".
  const keyText =
    key &&
    `Key of ${key
      .replace(/m$/, " minor")
      .replace("#", "♯")
      .replace(/^([A-G])b/, "$1♭")}`;

  return h.header
    .class("chart")
    .attr("style", left === undefined ? undefined : `padding-left: ${left}px`)
    .children(
      h.h1.children(piece.title || "Untitled"),
      h.p.children([keyText, `♩ = ${piece.tempo}`, tuning].filter(Boolean).join(" · ")),
    );
};
