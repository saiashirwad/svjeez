import { describe, expect, test } from "bun:test";
import { record } from "../../model/log.ts";
import type { LogEntry } from "../../model/log.ts";
import type { Op } from "../../model/ops.ts";
import { ok } from "../../model/testing.ts";
import { pieceFromText } from "../../model/text.ts";
import { EMPTY, pieceOf, receive } from "./replica.ts";
import type { Replica } from "./replica.ts";

const piece = ok(pieceFromText("q 0/6 2/6 3/6 5/6 |\nq 7/6 8/6 10/6 12/6 |", { id: "p" }));
const [first, second] = piece.measures;
const snapshot = (log: ReadonlyArray<LogEntry> = []) =>
  receive(EMPTY, {
    _tag: "Snapshot",
    piece,
    seq: log.length,
    log,
    takes: [],
    drills: [],
    messages: [],
    agents: [],
  }).replica;
const entries = (seq: number, opId: string, ops: ReadonlyArray<Op>) =>
  ok(record(piece, seq, { opId, author: "you", tab: "t", group: opId, label: opId, at: 0 }, ops))
    .entries;
const rename = (title: string): Op => ({ _tag: "SetProps", title });
const pending = (replica: Replica, opId: string, ops: ReadonlyArray<Op>): Replica => ({
  ...replica,
  pending: [...replica.pending, { opId, group: opId, label: opId, base: replica.seq, ops }],
});

describe("the replica", () => {
  test("shows the server's piece with the pending edits over it", () => {
    const replica = pending(snapshot(), "a", [rename("Mine")]);

    expect(replica.piece?.title).toBe("Untitled");
    expect(pieceOf(replica)?.title).toBe("Mine");
  });

  test("its own entries end their pending edit", () => {
    const replica = pending(snapshot(), "a", [rename("Mine")]);
    const after = receive(replica, { _tag: "Entries", entries: entries(0, "a", [rename("Mine")]) });

    expect(after.replica.pending).toEqual([]);
    expect(after.replica.seq).toBe(1);
    expect(after.replica.piece?.title).toBe("Mine");
  });

  test("others' entries rebase what is pending: an edit to a measure deleted first is dropped", () => {
    const replica = pending(snapshot(), "a", [
      { _tag: "SetHarmony", measure: second!.id, at: { n: 0, d: 1 }, chord: "G7" },
      rename("Mine"),
    ]);
    const after = receive(replica, {
      _tag: "Entries",
      entries: entries(0, "b", [{ _tag: "DeleteMeasures", ids: [second!.id] }]),
    }).replica;

    expect(after.pending.map((p) => p.ops)).toEqual([[rename("Mine")]]);
    expect(after.pending[0]?.base).toBe(1);
    expect(pieceOf(after)?.measures.map((m) => m.id)).toEqual([first!.id]);
  });

  test("a snapshot forgets pending edits its log already has", () => {
    const replica = pending(pending(snapshot(), "a", [rename("A")]), "b", [rename("B")]);
    const after = receive(replica, {
      _tag: "Snapshot",
      piece,
      seq: 1,
      log: entries(0, "a", [rename("A")]),
      takes: [],
      drills: [],
      messages: [],
      agents: [],
    }).replica;

    expect(after.pending.map((p) => p.opId)).toEqual(["b"]);
  });

  test("a rejection drops the edit and says why", () => {
    const replica = pending(snapshot(), "a", [rename("Mine")]);
    const after = receive(replica, { _tag: "Rejected", opId: "a", reason: "no measure x" });

    expect(after.replica.pending).toEqual([]);
    expect(after.notice).toBe('"a" was not applied: no measure x');
  });

  test("entries after a gap ask for a new hello", () => {
    const after = receive(snapshot(), { _tag: "Entries", entries: entries(1, "a", [rename("x")]) });

    expect(after.behind).toBe(true);
    expect(after.replica.seq).toBe(0);
  });
});
