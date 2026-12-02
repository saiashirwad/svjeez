import { describe, expect, test } from "bun:test";
import { jumpTo, undoFor } from "./log.ts";
import { newMeasureId, offset } from "./piece.ts";
import type { Beat } from "./piece.ts";
import { pieceFromText } from "./text.ts";
import { makeServer, ok } from "./testing.ts";

const BASE = "@C q 0/2 1/2 3/2 1/2 | q 2/3 0/3 2/3 r | @Am h 0/1+1/2 h r | q 1/1 3/1 h 5/1 |";
const rest: ReadonlyArray<Beat> = [{ duration: { value: 1, dots: 0 }, notes: [] }];
const lick: ReadonlyArray<Beat> = [{ duration: { value: 1, dots: 0 }, notes: [{ pitch: 60 }] }];

describe("the log", () => {
  test("undo takes back only this tab's latest group, though another tab edited since", () => {
    const start = ok(pieceFromText(BASE));
    const [m1, m2] = start.measures.map((m) => m.id);
    const server = makeServer(start);

    server.submit("a", [{ _tag: "ReplaceBeats", measure: m1!, beats: rest }]);
    server.submit("b", [{ _tag: "ReplaceBeats", measure: m2!, beats: lick }]);
    server.undo("a");

    expect(server.state.piece.measures[0]?.beats).toEqual(start.measures[0]?.beats);
    expect(server.state.piece.measures[1]?.beats).toEqual(lick);
    expect(server.state.log.at(-1)?.undoes).toBe("g1");
    // Nothing left for a; b's own undo is still there.
    expect(undoFor(server.state.log, "a")).toBeUndefined();
    expect(undoFor(server.state.log, "b")?.group).toBe("g2");
  });

  test("redo brings an undo back, until the tab edits again", () => {
    const start = ok(pieceFromText(BASE));
    const [m1, m2] = start.measures.map((m) => m.id);
    const server = makeServer(start);

    server.submit("a", [
      { _tag: "ReplaceBeats", measure: m1!, beats: rest },
      { _tag: "SetHarmony", measure: m1!, at: offset(0), chord: "F" },
    ]);
    server.submit("a", [{ _tag: "ReplaceBeats", measure: m2!, beats: lick }]);
    server.undo("a");
    server.undo("a");
    expect(server.state.piece).toEqual(start);
    server.redo("a");
    expect(server.state.piece.measures[0]?.harmony).toEqual([{ at: offset(0), chord: "F" }]);
    expect(server.state.piece.measures[1]?.beats).toEqual(start.measures[1]?.beats);
    // Undo now takes back the redone group.
    server.undo("a");
    expect(server.state.piece).toEqual(start);
    server.redo("a");
    server.submit("a", [{ _tag: "SetProps", tempo: 70 }]);
    expect(server.redo("a")).toBeUndefined();
  });

  test("undo skips a group whose measures another tab deleted since", () => {
    const start = ok(pieceFromText(BASE));
    const [m1, m2] = start.measures.map((m) => m.id);
    const server = makeServer(start);

    server.submit("a", [{ _tag: "ReplaceBeats", measure: m1!, beats: rest }]);
    server.submit("a", [{ _tag: "ReplaceBeats", measure: m2!, beats: rest }]);
    server.submit("b", [{ _tag: "DeleteMeasures", ids: [m2!] }]);
    server.undo("a");

    expect(server.state.piece.measures[0]?.beats).toEqual(start.measures[0]?.beats);
    expect(server.state.piece.measures.map((m) => m.id)).not.toContain(m2);
  });

  test("undoing an insert removes the measures another tab edited inside it", () => {
    const start = ok(pieceFromText(BASE));
    const server = makeServer(start);
    const fresh = { id: newMeasureId(), beats: rest, harmony: [], keys: [] };

    server.submit("a", [{ _tag: "InsertMeasures", after: null, measures: [fresh] }]);
    server.submit("b", [{ _tag: "ReplaceBeats", measure: fresh.id, beats: lick }]);
    server.undo("a");

    expect(server.state.piece).toEqual(start);
  });

  test("jumping back is an ordinary group: it restores the piece, and undo takes it back", () => {
    const start = ok(pieceFromText(BASE));
    const [m1, m2, m3] = start.measures.map((m) => m.id);
    const server = makeServer(start);

    server.submit("a", [{ _tag: "ReplaceBeats", measure: m1!, beats: rest }]);
    const atOne = server.state.piece;
    server.submit("b", [{ _tag: "DeleteMeasures", ids: [m2!] }]);
    server.submit("a", [
      { _tag: "SetHarmony", measure: m3!, at: offset(0), chord: "Bb" },
      { _tag: "SetProps", tempo: 60 },
    ]);
    const latest = server.state.piece;
    server.submit("a", jumpTo(server.state.log, 1));

    expect(server.state.piece).toEqual(atOne);
    server.undo("a");
    expect(server.state.piece).toEqual(latest);
  });
});
