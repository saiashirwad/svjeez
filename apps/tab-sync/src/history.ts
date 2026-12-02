/** The JSON the history, time-travel and restore routes speak. The WebSocket protocol is in ./protocol.ts. */
import { Schema } from "effect";
import { Doc } from "./core.ts";
import type { Op } from "./core.ts";

/** What an op did, without the measure text: how many measures it removed and inserted where, or the new tuning. */
export const OpSummary = Schema.Union([
  Schema.TaggedStruct("ReplaceMeasures", {
    from: Schema.Int,
    removed: Schema.Int,
    inserted: Schema.Int,
  }),
  Schema.TaggedStruct("SetTuning", { notes: Schema.Array(Schema.String) }),
]);

export const HistoryEntry = Schema.Struct({
  seq: Schema.Int,
  id: Schema.String,
  client: Schema.String,
  /** The account that sent it; empty for ops from before accounts. */
  user: Schema.String,
  /** When the room applied it, in ms since the epoch. */
  at: Schema.Int,
  op: OpSummary,
});

/** One page of the log, newest first. `next` is the `before` that asks for the page after it, or null at the start. */
export const History = Schema.Struct({
  entries: Schema.Array(HistoryEntry),
  next: Schema.NullOr(Schema.Int),
});

/** The doc as it was after op `seq`. */
export const DocAt = Schema.Struct({ seq: Schema.Int, doc: Doc });

export const RestoreRequest = Schema.Struct({ seq: Schema.Int });
/** `seq` is the room's seq after the restore; `applied` is how many ops it appended (0 if the doc already matched). */
export const Restored = Schema.Struct({
  seq: Schema.Int,
  restoredFrom: Schema.Int,
  applied: Schema.Int,
});

export const summarize = (op: Op): typeof OpSummary.Type =>
  op._tag === "SetTuning"
    ? { _tag: "SetTuning", notes: op.notes }
    : { _tag: "ReplaceMeasures", from: op.from, removed: op.count, inserted: op.lines.length };
