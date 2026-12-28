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

const measureText = ({ beats, width }: Measure, played: Set<number>): string => {
  const tokens: Array<string> = width === undefined ? [] : [`@width:${width}`];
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
    if (beat.key !== undefined) {
      tokens.push(`@key:${beat.key}`);
    }
    if (beat.chord !== undefined) {
      tokens.push(`@${beat.chord}`);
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

/** The chord and key in effect at a beat: the last markers before it, or nothing. */
/** The chord symbol and key in effect at a point, as markers name them. */
export interface Harmony {
  readonly chord: string | undefined;
  readonly key: string | undefined;
}

export const harmonyAt = (score: Score, index: number): Harmony => {
  let chord: string | undefined;
  let key: string | undefined;
  let at = 0;

  for (const { beats } of score.measures) {
    for (const beat of beats) {
      if (at++ >= index) {
        return { chord, key };
      }
      chord = beat.chord === "-" ? undefined : (beat.chord ?? chord);
      key = beat.key ?? key;
    }
  }

  return { chord, key };
};

/**
 * The beats of a range, in their measures: what `format()` writes for a selection. Its first beat carries the chord and
 * key in effect there, as markers, so the text says what it plays over. Beats are counted across the whole
 * score from 0, as `tabTimeline()` numbers them.
 */
export const select = (score: Score, range: BeatRange): Score => {
  const context = harmonyAt(score, range.from);
  let index = 0;

  const measures = score.measures.flatMap((measure) => {
    const beats = measure.beats.filter(() => {
      const at = index++;

      return at >= range.from && at <= range.to;
    });

    return beats.length > 0
      ? [{ beats, ...(measure.width !== undefined && { width: measure.width }) }]
      : [];
  });
  const [first, ...rest] = measures;
  const opening = first?.beats[0];

  if (!first || !opening) {
    return { measures };
  }
  // The selection opens with the harmony it starts in, so its text says what it plays over.
  const withContext = {
    ...opening,
    ...(opening.chord === undefined && context.chord !== undefined && { chord: context.chord }),
    ...(opening.key === undefined && context.key !== undefined && { key: context.key }),
  };

  return { measures: [{ ...first, beats: [withContext, ...first.beats.slice(1)] }, ...rest] };
};
