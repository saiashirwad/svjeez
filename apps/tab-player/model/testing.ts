/** What the model's tests share: unwrapping results, and a server's handling of submissions, undo and redo, in memory. */
import { Result } from "effect";
import { record, redoFor, undoFor } from "./log.ts";
import type { LogEntry } from "./log.ts";
import { rebase } from "./ops.ts";
import type { Op } from "./ops.ts";
import type { Piece } from "./piece.ts";

/** A result's success; a failure fails the test with its message. */
export const ok = <A, E>(result: Result.Result<A, E>): A => {
  if (Result.isFailure(result)) {
    throw new Error(String(result.failure));
  }
  return result.success;
};

/**
 * A piece and its log as the server keeps them. `submit` rebases ops made at `base` over what came after and
 * records them; `undo` and `redo` work them out from the log, as the server does for `Undo` and `Redo`.
 */
export const makeServer = (start: Piece) => {
  const state = { piece: start, log: [] as ReadonlyArray<LogEntry>, groups: 0 };
  const log = (tab: string, ops: ReadonlyArray<Op>, extra: Partial<LogEntry> = {}) => {
    const group = extra.group ?? `g${++state.groups}`;
    const done = ok(
      record(
        state.piece,
        state.log.length,
        { opId: group, author: "you", tab, group, label: extra.label ?? group, at: 0, ...extra },
        ops,
      ),
    );
    state.piece = done.piece;
    state.log = [...state.log, ...done.entries];

    return group;
  };

  return {
    state,
    submit: (tab: string, ops: ReadonlyArray<Op>, base = state.log.length) =>
      log(
        tab,
        rebase(
          ops,
          state.log.filter((e) => e.seq > base).map((e) => e.op),
        ),
      ),
    undo: (tab: string) => {
      const revert = undoFor(state.log, tab);

      return revert
        ? log(tab, revert.ops, { undoes: revert.group, label: revert.label })
        : undefined;
    },
    redo: (tab: string) => {
      const revert = redoFor(state.log, tab);

      return revert
        ? log(tab, revert.ops, { redoes: revert.group, label: revert.label })
        : undefined;
    },
  };
};
