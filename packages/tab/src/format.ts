import type { Beat, Measure, Note, Score } from "./types.ts";
import type { BeatRange } from "./timeline.ts";

const VALUES = "whqest";

/** A note as text. A tie is written `-`, unless nothing came before it on its string: then it is its fret. */
const noteText = (note: Note, played: Set<number>): string => {
  const tied = note.tied === true && played.has(note.string);
  played.add(note.string);
  const fret = tied
    ? "-"
    : note.ghost
      ? `(${note.fret})`
      : note.harmonic
        ? `<${note.fret}>`
        : String(note.fret);
  const to = note.to === "slur" ? "^" : note.to === "slide" ? "s" : "";
  const bend = note.bend === undefined ? "" : note.bend === 1 ? "b" : `b${note.bend}`;

  return `${fret}/${note.string}${to}${bend}${note.vibrato ? "~" : ""}`;
};

const measureText = ({ beats }: Measure, played: Set<number>): string => {
  const tokens: Array<string> = [];
  let value = "";
  let open: Beat["tuplet"];

  for (const beat of beats) {
    if (open && beat.tuplet !== open) {
      tokens.push("}");
      open = undefined;
    }
    if (beat.tuplet && beat.tuplet !== open) {
      tokens.push(`${beat.tuplet.count}{`);
      open = beat.tuplet;
      value = "";
    }
    const next = `${VALUES[Math.log2(beat.duration)] ?? "q"}${".".repeat(beat.dots)}`;

    if (next !== value) {
      tokens.push(next);
      value = next;
    }
    tokens.push(
      beat.notes.length === 0 ? "r" : beat.notes.map((note) => noteText(note, played)).join("+"),
    );
  }
  if (open) {
    tokens.push("}");
  }

  return tokens.join(" ");
};

/**
 * Writes a score as tab text, one measure a line, that `parse()` reads back to the same score. Comments and spacing
 * are not kept. Hammer-ons and pull-offs are written `^`.
 */
export const format = (score: Score): string => {
  // Strings that have sounded so far, so a tie with nothing before it, as at the start of a selection, still reads.
  const played = new Set<number>();

  return score.measures.map((m) => `${measureText(m, played)} |`).join("\n");
};

/**
 * The beats of a range, in their measures: what `format()` writes for a selection. Beats are counted across the whole
 * score from 0, as `tabTimeline()` numbers them.
 */
export const select = (score: Score, range: BeatRange): Score => {
  let index = 0;

  return {
    measures: score.measures.flatMap((measure) => {
      const beats = measure.beats.filter(() => {
        const at = index++;

        return at >= range.from && at <= range.to;
      });

      return beats.length > 0 ? [{ beats }] : [];
    }),
  };
};
