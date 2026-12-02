/**
 * What is kept about passages of a piece, next to it, each anchored by a Span: takes (proposed versions to audition and
 * keep), drills (practice setups) and the conversation with agents.
 */
import { Result, Schema } from "effect";
import { SoundSettings } from "../src/audio/settings.ts";
import { replacing, OpRejected } from "./ops.ts";
import type { Op } from "./ops.ts";
import { MeasureContent, measureNumber, measuresOfSpan, Span } from "./piece.ts";
import type { Piece } from "./piece.ts";

export const TakeId = Schema.String.pipe(Schema.brand("TakeId"));
export type TakeId = typeof TakeId.Type;

/**
 * A version of a span to audition: what its measures would hold. Agents' answers arrive as takes; keeping one puts it
 * in the piece as one undoable group. It may hold more or fewer measures than the span.
 */
export const Take = Schema.Struct({
  id: TakeId,
  span: Span,
  measures: Schema.Array(MeasureContent).check(Schema.isMinLength(1)),
  /** "Bebop", "Take 2". */
  label: Schema.String,
  /** "you", "agent", or another name. */
  author: Schema.String,
  /** ms since the epoch. */
  created: Schema.Finite,
});
export type Take = typeof Take.Type;

/** A practice tempo: one bpm, or a ramp that adds `step` bpm every `every` loop passes from `start` up to `max`. */
export const DrillTempo = Schema.Union([
  Schema.TaggedStruct("Fixed", { bpm: Schema.Finite }),
  Schema.TaggedStruct("Ramp", {
    start: Schema.Finite,
    step: Schema.Finite,
    every: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
    max: Schema.Finite,
  }),
]);
export type DrillTempo = typeof DrillTempo.Type;

/** A named practice setup: what to loop (the whole piece for `null`), how fast, and the mix. */
export const Drill = Schema.Struct({
  id: Schema.String,
  span: Schema.NullOr(Span),
  name: Schema.String,
  tempo: DrillTempo,
  mix: SoundSettings,
  created: Schema.Finite,
});
export type Drill = typeof Drill.Type;

/** One message in a piece's conversation, from the person or an agent, about a span or the whole piece. */
export const Message = Schema.Struct({
  id: Schema.String,
  piece: Schema.String,
  span: Schema.optionalKey(Span),
  from: Schema.Literals(["you", "agent"]),
  text: Schema.String,
  /** ms since the epoch. */
  at: Schema.Finite,
  /** The takes an agent offered with this message. */
  takes: Schema.optionalKey(Schema.Array(TakeId)),
});
export type Message = typeof Message.Type;

/**
 * Keeping a take: the ops that put its measures in place of its span's (see `replacing`), and the label to log them
 * under as one group, "Kept take 'Bebop' for m. 9–10". Fails when the span's measures were deleted.
 */
export const keepTake = (
  piece: Piece,
  take: Take,
): Result.Result<{ readonly ops: ReadonlyArray<Op>; readonly label: string }, OpRejected> => {
  const ids = measuresOfSpan(piece, take.span);
  const first = ids?.[0];
  const last = ids?.at(-1);

  if (!ids || first === undefined || last === undefined) {
    return Result.fail(
      new OpRejected({ message: `take '${take.label}' is for measures that were deleted` }),
    );
  }
  const [a, b] = [measureNumber(piece, first), measureNumber(piece, last)];
  const label = `Kept take '${take.label}' for m. ${a === b ? a : `${a}–${b}`}`;

  return Result.map(replacing(piece, ids, take.measures), (ops) => ({ ops, label }));
};
