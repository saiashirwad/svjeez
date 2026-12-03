import type { Html } from "@effect/ui/html";
import { chordText } from "../doc/score.ts";

/** The root, its accidental, the rest: "Bm11", "F#7#9", "Dmaj7#11/A". As the score sets a symbol. */
const SYMBOL = /^([A-G])([#b]?)([^/]*)(?:\/([A-G][#b]?))?$/;

const signs = (text: string) =>
  text
    .replace("maj", "△")
    .replace("dim", "°")
    .replace("aug", "+")
    .replaceAll(/([#b])(?=\d)/g, (sign) => (sign === "#" ? "♯" : "♭"));

/**
 * A chord symbol as the score sets it: the root large, a minor "m" beside it, and everything after raised and smaller
 * with real accidentals, △ for major, ° for diminished and ø for half-diminished, then the slash bass.
 */
export const ChordSymbol = <M>(h: Html.H<M>, symbol: string) => {
  const parts = SYMBOL.exec(symbol);

  if (parts === null) {
    return h.span.class("chord-symbol").children(symbol);
  }
  const [, letter = "", accidental = "", quality = "", bass] = parts;
  const half = quality.startsWith("m7b5");
  const rest = half ? quality.slice(4) : quality;
  const minor = !half && /^m(?!aj)/.test(rest);
  const raised = signs(minor ? rest.replace(/^m(in)?/, "") : rest);

  return h.span
    .class("chord-symbol")
    .attrs({ "aria-label": symbol })
    .children(
      letter,
      accidental !== "" && h.span.class("acc").children(accidental === "#" ? "♯" : "♭"),
      minor && h.span.class("quality").children("m"),
      half && h.sup.children("ø"),
      raised !== "" && h.sup.children(raised),
      bass !== undefined && h.span.class("bass").children(`/${chordText(bass)}`),
    );
};
