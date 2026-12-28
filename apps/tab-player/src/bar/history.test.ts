import { describe, expect, test } from "bun:test";
import { record } from "../../model/log.ts";
import { ok } from "../../model/testing.ts";
import { pieceFromText } from "../../model/text.ts";
import { stepsOf } from "./History.ts";

const piece = ok(pieceFromText("q 0/6 r r r |"));
const meta = (group: string, author: string) => ({
  opId: group,
  author,
  tab: "t",
  group,
  label: group === "a" ? "Renamed" : "Tempo",
  at: 0,
});

describe("the History panel", () => {
  test("lists each group once, newest first, at its last entry", () => {
    const a = ok(
      record(piece, 0, meta("a", "you"), [
        { _tag: "SetProps", title: "x" },
        { _tag: "SetProps", title: "y" },
      ]),
    );
    const b = ok(record(a.piece, 2, meta("b", "agent"), [{ _tag: "SetProps", tempo: 90 }]));

    expect(stepsOf([...a.entries, ...b.entries])).toEqual([
      { group: "b", label: "Tempo", author: "agent", at: 0, seq: 3 },
      { group: "a", label: "Renamed", author: "you", at: 0, seq: 2 },
    ]);
  });
});
