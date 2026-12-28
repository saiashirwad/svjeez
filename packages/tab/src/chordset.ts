import type { Font } from "svjeez";
import { GLYPHS } from "./glyphs.ts";

type MarkName = "sharp" | "flat" | "dim" | "halfDim" | "aug" | "major7";

/** One piece of a typeset chord symbol, `x` from its left edge and `rise` above the baseline, in pixels. */
export type Piece =
  | {
      readonly kind: "text";
      readonly text: string;
      readonly x: number;
      readonly rise: number;
      readonly size: number;
      /** Slash basses are drawn fainter than the symbol. */
      readonly bass: boolean;
    }
  | {
      readonly kind: "mark";
      readonly mark: MarkName;
      readonly x: number;
      /** The baseline of the mark's outline. */
      readonly rise: number;
      /** Pixels per Bravura staff space. */
      readonly space: number;
      readonly bass: boolean;
    };

/** How big each part of a chord symbol is, as a share of the root letter. */
const QUALITY = 0.85;
const EXTENSION = 0.7;
const BASS = 0.8;
/** Staff spaces per pixel of type size: accidentals stand about 0.6 of it tall, the diamond, circle and plus a little under. */
const ACCIDENTAL = 0.24;
const SYMBOL = 0.3;

const CHORD = /^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/;

/**
 * Typesets a chord symbol such as "Asus4/E" or "F#m7b5": the root at `size`, a minor "m" beside it, everything after
 * as a raised superscript with real accidentals and the standard dim, half-dim, aug and major-seventh signs, then the
 * slash bass. Text that is not a chord symbol stays one plain run.
 */
export const typeset = (face: Font, name: string, size: number) => {
  const cap = (n: number) => (face.metrics.capHeight ?? 0.72) * n;
  const pieces: Array<Piece> = [];
  let x = 0;
  const text = (s: string, fontSize: number, rise: number, bass = false) => {
    pieces.push({ kind: "text", text: s, x, rise, size: fontSize, bass });
    x += face.measure(s, fontSize);
  };
  // A mark's top lands at `top` above the baseline, so signs line up with the letters beside them.
  const mark = (m: MarkName, scale: number, top: number, bass = false) => {
    const space = scale * (m === "sharp" || m === "flat" ? ACCIDENTAL : SYMBOL);
    pieces.push({ kind: "mark", mark: m, x, rise: top + GLYPHS[m].top * space, space, bass });
    x += GLYPHS[m].width * space + 0.06 * scale;
  };
  const parts = CHORD.exec(name);

  if (parts === null) {
    text(name, size, 0);

    return { pieces, width: x };
  }
  const [, letter = "", accidental = "", quality = "", bassLetter, bassAccidental] = parts;

  text(letter, size, 0);

  if (accidental !== "") {
    x += 0.03 * size;
    mark(accidental === "#" ? "sharp" : "flat", size, cap(size) + 0.12 * size);
  }
  let rest = quality;

  if (rest.startsWith("m7b5")) {
    // Half-diminished stands where "m7b5" would.
    mark("halfDim", EXTENSION * size * 1.15, cap(size));
    rest = rest.slice(4);
  } else if (/^m(?!aj)/.test(rest)) {
    text("m", QUALITY * size, 0);
    rest = rest.replace(/^m(in)?/, "");
  }
  const sup = EXTENSION * size;

  x += 0.04 * size;

  const raise = cap(size) - cap(sup);
  let run = "";
  const flush = () => {
    if (run !== "") {
      text(run, sup, raise);
      run = "";
    }
  };

  for (let i = 0; i < rest.length; i++) {
    const here = rest.slice(i);
    const sign = /^(dim|aug|\+|maj(?=7))/.exec(here)?.[1];
    const accidental = /^[#b](?=\d)/.test(here);

    if (sign !== undefined || accidental) {
      flush();
    }

    if (sign === "maj") {
      mark("major7", sup, cap(size));
      i += 2;
    } else if (sign !== undefined) {
      mark(sign === "dim" ? "dim" : "aug", sup, cap(size));
      i += sign.length - 1;
    } else if (accidental) {
      mark(here[0] === "#" ? "sharp" : "flat", sup, cap(size));
    } else {
      run += here[0];
    }
  }
  flush();

  if (bassLetter !== undefined) {
    const small = BASS * size;

    x += 0.08 * size;
    text("/", small, 0, true);
    text(bassLetter, small, 0, true);

    if (bassAccidental !== undefined && bassAccidental !== "") {
      x += 0.03 * small;
      mark(bassAccidental === "#" ? "sharp" : "flat", small, cap(small) + 0.12 * small, true);
    }
  }

  return { pieces, width: x };
};
