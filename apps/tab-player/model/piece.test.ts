import { describe, expect, test } from "bun:test";
import { applyAll } from "./ops.ts";
import {
  beatAt,
  harmonyAt,
  newMeasureId,
  offset,
  positionAt,
  resolveSpan,
  secondsAt,
  spanOfMeasures,
  spell,
  timeline,
} from "./piece.ts";
import { pieceFromText } from "./text.ts";
import { ok } from "./testing.ts";

const BASE =
  "@key:F @F q 1/1 3/1 h 5/1 | q 2/3 0/3 2/3 r | @Gm7 h 3/1 @C7 h 0/1 | @N.C. w r | w r |";

describe("the piece", () => {
  test("a chord holds from its mark across barlines, until the next mark or N.C.", () => {
    const piece = ok(pieceFromText(BASE));
    const at = (m: number, n: number, d: number) =>
      harmonyAt(piece, { measure: piece.measures[m]?.id ?? newMeasureId(), at: offset(n, d) });

    expect(at(1, 0, 1)).toEqual({ chord: "F", key: "F" });
    expect(at(2, 1, 4)).toEqual({ chord: "Gm7", key: "F" });
    expect(at(2, 1, 2)).toEqual({ chord: "C7", key: "F" });
    expect(at(4, 0, 1)).toEqual({ chord: undefined, key: "F" });
    expect(harmonyAt(piece, { measure: newMeasureId(), at: offset(0) })).toBeUndefined();
  });

  test("names are spelled for the key", () => {
    expect(spell(70, { chord: undefined, key: "F" })).toBe("Bb4");
    expect(spell(70, { chord: undefined, key: "E" })).toBe("A#4");
    expect(spell(63, { chord: "Cm7", key: undefined }, { octave: false })).toBe("Eb");
  });

  test("the timeline places measures and beats in seconds at the piece's tempo", () => {
    const piece = { ...ok(pieceFromText(BASE)), tempo: 120 };
    const line = timeline(piece);
    const second = piece.measures[1]!;

    expect(line.measures.map((m) => m.start)).toEqual([0, 2, 4, 6, 8]);
    expect(line.duration).toBe(10);
    expect(secondsAt(line, { measure: second.id, at: offset(3, 4) })).toBe(3.5);
    expect(positionAt(line, 3.5)).toEqual({ measure: second.id, at: offset(3, 4) });
    expect(beatAt(line, { measure: second.id, at: offset(3, 4) })?.index).toBe(6);
  });

  test("a span of measures lives through inserts and deletes around and inside it", () => {
    const piece = ok(pieceFromText(BASE));
    const span = spanOfMeasures(piece, 1, 3)!;
    const [m1, m2, m3, m4] = piece.measures.map((m) => m.id);
    const blank = {
      id: newMeasureId(),
      beats: [{ duration: { value: 1 as const, dots: 0 }, notes: [] }],
      harmony: [],
      keys: [],
    };

    expect(resolveSpan(timeline(piece), span)).toMatchObject({
      measures: { from: 1, to: 3 },
      beats: { from: 3, to: 9 },
    });
    const moved = ok(
      applyAll(piece, [
        { _tag: "InsertMeasures", after: null, measures: [blank] },
        { _tag: "DeleteMeasures", ids: [m3!] },
        {
          _tag: "InsertMeasures",
          after: m2!,
          measures: [
            { ...blank, id: newMeasureId() },
            { ...blank, id: newMeasureId() },
          ],
        },
      ]),
    );

    expect(resolveSpan(timeline(moved), span)).toMatchObject({ measures: { from: 2, to: 5 } });
    expect(
      resolveSpan(timeline(ok(applyAll(piece, [{ _tag: "DeleteMeasures", ids: [m4!] }]))), span),
    ).toBe("orphaned");
    expect(
      resolveSpan(
        timeline(ok(applyAll(piece, [{ _tag: "DeleteMeasures", ids: [m2!, m1!] }]))),
        span,
      ),
    ).toBe("orphaned");
  });

  test("a span grows with the measure it ends in", () => {
    const piece = ok(pieceFromText(BASE));
    const span = spanOfMeasures(piece, 0, 0)!;
    const longer = ok(
      applyAll(piece, [
        {
          _tag: "ReplaceBeats",
          measure: piece.measures[0]!.id,
          beats: [{ duration: { value: 1, dots: 1 }, notes: [] }],
        },
      ]),
    );

    expect(resolveSpan(timeline({ ...longer, tempo: 120 }), span)).toMatchObject({
      start: 0,
      end: 3,
    });
  });
});
