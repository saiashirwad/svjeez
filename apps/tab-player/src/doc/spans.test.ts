import { describe, expect, test } from "bun:test";
import { ok } from "../../model/testing.ts";
import { pieceFromText } from "../../model/text.ts";
import { beatsOfSpan, drawnOf, secondsOfSpan, spanLabel, spanOfBeats } from "./spans.ts";

const piece = ok(pieceFromText("q 0/6 2/6 3/6 5/6 |\nq 7/6 8/6 10/6 12/6 |", { tempo: 120 }));

describe("spans and beats", () => {
  test("a run of beats is a span, and back", () => {
    const span = spanOfBeats(piece, { from: 5, to: 1 });

    expect(span).toEqual({
      from: { measure: piece.measures[0]!.id, at: { n: 1, d: 4 } },
      to: { measure: piece.measures[1]!.id, at: { n: 1, d: 2 } },
    });
    expect(span && beatsOfSpan(piece, span)).toEqual({ from: 1, to: 5 });
    expect(span && spanLabel(piece, span)).toBe("m. 1–2");
  });

  test("a span to a measure's last beat ends at its end, and plays at the piece's tempo", () => {
    const span = spanOfBeats(piece, { from: 4, to: 7 });

    expect(span?.to.at).toBe("end");
    expect(span && secondsOfSpan(piece, span)).toEqual([2, 4]);
  });

  test("the drawing is made once per piece", () => {
    expect(drawnOf(piece)).toBe(drawnOf(piece));
    expect(drawnOf(piece).score.split("\n")[0]).toBe("q 0/6 2/6 3/6 5/6 |");
    expect(drawnOf(piece).bpm).toBe(120);
  });
});
