/**
 * A piece's log: every op the server applied, in order, with its inverse. It is the only history: undo, redo, the
 * History panel and jumping back are all read from it.
 */
import { Result, Schema } from "effect";
import { tuningNames } from "./fret.ts";
import { apply, invert, Op, rebase } from "./ops.ts";
import type { OpRejected } from "./ops.ts";
import type { MeasureId, Piece } from "./piece.ts";

/** One applied op. A submission of several ops logs one entry each, with the same `opId`, `group` and `label`. */
export const LogEntry = Schema.Struct({
  /** The server's order, from 1, without gaps. */
  seq: Schema.Int,
  /** The submitting client's id for the submission; a resent one is recognised by it. */
  opId: Schema.String,
  /** "you" for the person, "agent" for an agent, or another name. */
  author: Schema.String,
  /** The page (browser tab) or agent connection that sent it: undo and redo are per tab. */
  tab: Schema.String,
  /** What undoes together: one gesture, one kept take, one agent edit. */
  group: Schema.String,
  /** What it did, as people say it: "Kept take 'Bebop' for m. 9–10". */
  label: Schema.String,
  /** When the server applied it, in ms since the epoch. */
  at: Schema.Finite,
  op: Op,
  /** The ops that undid it right after it was applied. */
  inverse: Schema.Array(Op),
  /** Set on the entries of an undo: the group it undoes. */
  undoes: Schema.optionalKey(Schema.String),
  /** Set on the entries of a redo: the group it redoes. */
  redoes: Schema.optionalKey(Schema.String),
});
export type LogEntry = typeof LogEntry.Type;

/** Everything a submission's entries share. */
export type EntryMeta = Omit<LogEntry, "seq" | "op" | "inverse">;

/**
 * Applies a submission's ops after log entry `seq`, and the entries that log them, each with its inverse worked out on
 * the piece just before it. Nothing is applied if any op is refused.
 */
export const record = (
  piece: Piece,
  seq: number,
  meta: EntryMeta,
  ops: ReadonlyArray<Op>,
): Result.Result<
  { readonly piece: Piece; readonly entries: ReadonlyArray<LogEntry> },
  OpRejected
> =>
  ops.reduce<
    Result.Result<{ readonly piece: Piece; readonly entries: ReadonlyArray<LogEntry> }, OpRejected>
  >(
    (done, op) =>
      Result.flatMap(done, ({ piece: before, entries }) =>
        Result.map(apply(before, op), (after) => ({
          piece: after,
          entries: [
            ...entries,
            { ...meta, seq: seq + entries.length + 1, op, inverse: invert(before, op) },
          ],
        })),
      ),
    Result.succeed({ piece, entries: [] }),
  );

/**
 * The ops that take back the entries numbered in `seqs`, to apply now: their inverses, newest first, each rebased
 * over the later entries not being taken back. An inverse that touches a measure deleted since is dropped.
 */
export const revert = (
  log: ReadonlyArray<LogEntry>,
  seqs: ReadonlySet<number>,
): ReadonlyArray<Op> =>
  log
    .filter((entry) => seqs.has(entry.seq))
    .toSorted((a, b) => b.seq - a.seq)
    .flatMap((entry) =>
      rebase(
        entry.inverse,
        log.flatMap((later) => (later.seq > entry.seq && !seqs.has(later.seq) ? [later.op] : [])),
      ),
    );

/** An undo or a redo worked out for a tab: the group it takes back or brings back, and the ops that do it now. */
export interface Revert {
  readonly kind: "undo" | "redo";
  /** The group undone or redone; log the ops with `undoes` or `redoes` set to it. */
  readonly group: string;
  readonly ops: ReadonlyArray<Op>;
  /** "Undo: Edited m. 3". */
  readonly label: string;
}

/** Where each of a tab's groups stands: done or undone, by which group's entries, at which seq. */
const statesOf = (log: ReadonlyArray<LogEntry>, tab: string) => {
  const states = new Map<
    string,
    { readonly done: boolean; readonly by: string; readonly seq: number }
  >();
  let edited = 0;

  for (const entry of log) {
    if (entry.tab !== tab) {
      continue;
    }
    if (entry.undoes !== undefined) {
      states.set(entry.undoes, { done: false, by: entry.group, seq: entry.seq });
    } else if (entry.redoes !== undefined) {
      states.set(entry.redoes, { done: true, by: entry.group, seq: entry.seq });
    } else {
      states.set(entry.group, { done: true, by: entry.group, seq: entry.seq });
      edited = entry.seq;
    }
  }
  return { states: [...states].toSorted(([, a], [, b]) => b.seq - a.seq), edited };
};

/** The ops that take back one group's entries now, or nothing when they all touch measures gone since. */
const revertGroup = (log: ReadonlyArray<LogEntry>, group: string) =>
  revert(log, new Set(log.flatMap((entry) => (entry.group === group ? [entry.seq] : []))));

const labelOf = (log: ReadonlyArray<LogEntry>, group: string) =>
  log.find((entry) => entry.group === group)?.label ?? "edit";

/**
 * What undo does for a tab: take back its latest group that is done (made, or redone since its undo), rebased over
 * everything after it, whoever made it. Other tabs' groups are never touched. A group whose ops all fell away, because
 * its measures were deleted since, is skipped. Nothing when there is nothing to undo.
 */
export const undoFor = (log: ReadonlyArray<LogEntry>, tab: string): Revert | undefined => {
  for (const [group, state] of statesOf(log, tab).states) {
    const ops = state.done ? revertGroup(log, state.by) : [];

    if (ops.length > 0) {
      return { kind: "undo", group, ops, label: `Undo: ${labelOf(log, group)}` };
    }
  }
  return undefined;
};

/**
 * What redo does for a tab: bring back its most recently undone group by taking back that undo. Only while the tab
 * has made no new edit since the undo, as in any editor. Nothing when there is nothing to redo.
 */
export const redoFor = (log: ReadonlyArray<LogEntry>, tab: string): Revert | undefined => {
  const { states, edited } = statesOf(log, tab);

  for (const [group, state] of states) {
    const ops = !state.done && state.seq > edited ? revertGroup(log, state.by) : [];

    if (ops.length > 0) {
      return { kind: "redo", group, ops, label: `Redo: ${labelOf(log, group)}` };
    }
  }
  return undefined;
};

/** The ops that bring the piece back to how it was after entry `seq`: submitted as one ordinary, undoable group. */
export const jumpTo = (log: ReadonlyArray<LogEntry>, seq: number): ReadonlyArray<Op> =>
  revert(log, new Set(log.flatMap((entry) => (entry.seq > seq ? [entry.seq] : []))));

/** Measure numbers as people say them: "m. 3", "m. 3–5", "m. 3–5, 8". */
const measuresText = (piece: Piece, ids: ReadonlyArray<MeasureId>): string => {
  const numbers = [...new Set(ids.map((id) => piece.measures.findIndex((m) => m.id === id) + 1))]
    .filter((n) => n > 0)
    .toSorted((a, b) => a - b);
  const runs: Array<[number, number]> = [];

  for (const n of numbers) {
    const last = runs.at(-1);

    if (last && last[1] === n - 1) {
      last[1] = n;
    } else {
      runs.push([n, n]);
    }
  }
  return `m. ${runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(", ")}`;
};

/** A short label for ops about to be applied to `piece`, for the log when the sender gave none: "Edited m. 3–4". */
export const describe = (piece: Piece, ops: ReadonlyArray<Op>): string => {
  const of = <T extends Op["_tag"]>(tag: T) =>
    ops.filter((op): op is Extract<Op, { _tag: T }> => op._tag === tag);
  const added = of("InsertMeasures").reduce((n, op) => n + op.measures.length, 0);
  const parts = [
    ...(added > 0 ? [`Added ${added} measure${added === 1 ? "" : "s"}`] : []),
    ...(of("ReplaceBeats").length > 0
      ? [
          `Edited ${measuresText(
            piece,
            of("ReplaceBeats").map((op) => op.measure),
          )}`,
        ]
      : []),
    ...(of("DeleteMeasures").length > 0
      ? [
          `Deleted ${measuresText(
            piece,
            of("DeleteMeasures").flatMap((op) => op.ids),
          )}`,
        ]
      : []),
    ...of("SetHarmony").map((op) =>
      op.chord === null
        ? `Removed a chord in ${measuresText(piece, [op.measure])}`
        : `${op.chord} in ${measuresText(piece, [op.measure])}`,
    ),
    ...of("SetKey").map((op) =>
      op.key === null
        ? `Removed a key in ${measuresText(piece, [op.measure])}`
        : `Key of ${op.key} from ${measuresText(piece, [op.measure])}`,
    ),
    ...of("SetProps").flatMap((op) => [
      ...(op.title !== undefined ? [`Renamed to "${op.title}"`] : []),
      ...(op.tuning !== undefined ? [`Tuned to ${tuningNames(op.tuning).join(" ")}`] : []),
      ...(op.meter !== undefined ? [`Meter ${op.meter.beats}/${op.meter.unit}`] : []),
      ...(op.tempo !== undefined ? [`Tempo ${op.tempo}`] : []),
    ]),
  ];

  return parts.length === 0
    ? "No change"
    : parts.slice(0, 3).join("; ") + (parts.length > 3 ? "…" : "");
};
