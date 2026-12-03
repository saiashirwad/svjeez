/**
 * Between the piece's spans and what the drawing works in: beat indexes across the piece (as @svjeez/tab's timeline
 * counts them, one for one with the piece's beats) and seconds. Also the text the drawing is made from, kept per piece.
 */
import { format } from "@svjeez/tab";
import type { BeatRange } from "@svjeez/tab";
import { renderOf } from "../../model/fret.ts";
import {
  addOffsets,
  compareOffsets,
  measureNumber,
  resolveSpan,
  timeline,
} from "../../model/piece.ts";
import type { Piece, Span, Timeline } from "../../model/piece.ts";

/** What a piece is drawn and played from: tab text with frets for its tuning, the tuning's names, its tempo and its timeline. */
export interface Drawn {
  readonly score: string;
  readonly tuning: ReadonlyArray<string>;
  readonly bpm: number;
  readonly line: Timeline;
}

const drawn = new WeakMap<Piece, Drawn>();

/** The piece as the drawing takes it, worked out once per piece: every change makes a new piece. */
export const drawnOf = (piece: Piece): Drawn => {
  const kept = drawn.get(piece);

  if (kept) {
    return kept;
  }
  const render = renderOf(piece);
  const made = {
    score: format(render.score),
    tuning: render.tuning,
    bpm: render.bpm,
    line: timeline(piece),
  };
  drawn.set(piece, made);

  return made;
};

/** The span beats `from` to `to` cover, both included, in either order; nothing for beats the piece doesn't have. */
export const spanOfBeats = (piece: Piece, { from, to }: BeatRange): Span | undefined => {
  const { line } = drawnOf(piece);
  const first = line.beats[Math.min(from, to)];
  const last = line.beats[Math.max(from, to)];
  const start = first && line.measures[first.measure];
  const stop = last && line.measures[last.measure];

  if (!first || !last || !start || !stop) {
    return undefined;
  }
  const end = addOffsets(last.at, last.length);

  return {
    from: { measure: start.id, at: first.at },
    to: { measure: stop.id, at: compareOffsets(end, stop.length) >= 0 ? "end" : end },
  };
};

/** The beats a span covers now; nothing once it is orphaned. */
export const beatsOfSpan = (piece: Piece, span: Span): BeatRange | undefined => {
  const resolved = resolveSpan(drawnOf(piece).line, span);

  return resolved === "orphaned" ? undefined : resolved.beats;
};

/** When a span plays, in seconds at the piece's tempo; nothing once it is orphaned. */
export const secondsOfSpan = (piece: Piece, span: Span): readonly [number, number] | undefined => {
  const resolved = resolveSpan(drawnOf(piece).line, span);

  return resolved === "orphaned" ? undefined : [resolved.start, resolved.end];
};

/** A span as people say it: "m. 3", "m. 3–5"; "gone" once its measures were deleted. */
export const spanLabel = (piece: Piece, span: Span): string => {
  const resolved = resolveSpan(drawnOf(piece).line, span);

  if (resolved === "orphaned") {
    return "gone";
  }
  const { from, to } = resolved.measures;
  const [a, b] = [piece.measures[from], piece.measures[to]].map((m) =>
    m ? measureNumber(piece, m.id) : "?",
  );

  return a === b ? `m. ${a}` : `m. ${a}–${b}`;
};

/** Whether two spans share a measure. */
export const overlaps = (piece: Piece, a: Span, b: Span): boolean => {
  const { line } = drawnOf(piece);
  const [x, y] = [resolveSpan(line, a), resolveSpan(line, b)];

  return (
    x !== "orphaned" &&
    y !== "orphaned" &&
    x.measures.from <= y.measures.to &&
    y.measures.from <= x.measures.to
  );
};
