import { describe, expect, test } from "bun:test";
import { Result, Schema } from "effect";
import { applyAll } from "./ops.ts";
import { keepTake, TakeId } from "./passage.ts";
import type { Take } from "./passage.ts";
import { offset, spanOfMeasures } from "./piece.ts";
import { ClientFrame, ServerFrame } from "./protocol.ts";
import { readText, pieceFromText } from "./text.ts";
import { makeServer, ok } from "./testing.ts";

const BASE = "@Dm7 q 5/5 r r r | @G7 q 3/6 r r r | @Cmaj7 w 3/5 | w r |";

describe("passages", () => {
  test("keeping a take is one labelled group of ops, and one undo takes it back", () => {
    const piece = ok(pieceFromText(BASE));
    const take: Take = {
      id: TakeId.make("t1"),
      span: spanOfMeasures(piece, 0, 1)!,
      measures: ok(
        readText("@Dm7 e 5/5 3/4 5/4 7/4 q 6/3 r | @G7 e 5/4 7/4 9/4 7/4 q 5/4 r |", piece.tuning),
      ),
      label: "Bebop",
      author: "agent",
      created: 0,
    };
    const kept = ok(keepTake(piece, take));

    expect(kept.label).toBe("Kept take 'Bebop' for m. 1–2");
    expect(kept.ops.map((op) => op._tag)).toEqual(["ReplaceBeats", "ReplaceBeats"]);
    const server = makeServer(piece);
    server.submit("a", kept.ops);

    expect(server.state.piece.measures.slice(0, 2).map(({ id: _, ...m }) => m)).toEqual([
      ...take.measures,
    ]);
    server.undo("a");
    expect(server.state.piece).toEqual(piece);
    // Its measures gone, the take can't be kept.
    const gone = ok(applyAll(piece, [{ _tag: "DeleteMeasures", ids: [piece.measures[1]!.id] }]));

    expect(Result.isFailure(keepTake(gone, take))).toBe(true);
  });

  test("protocol frames round-trip as JSON", () => {
    const piece = ok(pieceFromText(BASE));
    const submit = {
      _tag: "Submit" as const,
      opId: "o1",
      group: "g1",
      label: "Edited m. 1",
      base: 3,
      ops: [
        {
          _tag: "SetHarmony" as const,
          measure: piece.measures[0]!.id,
          at: offset(1, 2),
          chord: "A7",
        },
      ],
    };
    const snapshot = {
      _tag: "Snapshot" as const,
      piece,
      seq: 0,
      log: [],
      takes: [],
      drills: [],
      messages: [],
      agents: [],
    };

    expect(Schema.decodeSync(ClientFrame)(Schema.encodeSync(ClientFrame)(submit))).toEqual(submit);
    expect(Schema.decodeSync(ServerFrame)(Schema.encodeSync(ServerFrame)(snapshot))).toEqual(
      snapshot,
    );
    expect(
      Result.isFailure(
        Schema.decodeResult(ClientFrame)(
          JSON.stringify({ ...submit, ops: [{ ...submit.ops[0], chord: "Hm" }] }),
        ),
      ),
    ).toBe(true);
  });
});
