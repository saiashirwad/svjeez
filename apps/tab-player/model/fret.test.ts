import { parseNotes } from "@svjeez/tab";
import { describe, expect, test } from "bun:test";
import { Result } from "effect";
import { fretsOf, renderOf, tuningNames } from "./fret.ts";
import { apply } from "./ops.ts";
import { harmonyAt, newMeasureId } from "./piece.ts";
import { pieceFromText, readNotes } from "./text.ts";
import { ok } from "./testing.ts";

describe("derived frets", () => {
  test("retuning keeps every pitch and moves the frets", () => {
    const piece = ok(pieceFromText("q 3/6 0/6 5/5 0/1 |"));
    const dropD = ok(apply(piece, { _tag: "SetProps", tuning: [64, 59, 55, 50, 45, 38] }));

    expect(dropD.measures).toEqual(piece.measures);
    expect(fretsOf(piece)[0]?.map((beat) => beat[0])).toEqual([
      { string: 6, fret: 3 },
      { string: 6, fret: 0 },
      { string: 5, fret: 5 },
      { string: 1, fret: 0 },
    ]);
    expect(fretsOf(dropD)[0]?.map((beat) => beat[0])).toEqual([
      { string: 6, fret: 5 },
      { string: 6, fret: 2 },
      { string: 5, fret: 5 },
      { string: 1, fret: 0 },
    ]);
    expect(tuningNames(dropD.tuning)).toEqual(["E", "B", "G", "D", "A", "D"]);
  });

  test("free notes are fingered as parseNotes fingers the line: the hand moving least", () => {
    const tuning = [64, 59, 55, 50, 45, 40];
    const line = "e D4 F4 A4 C5 E5 C5 A4 F4 |";
    const [content] = ok(readNotes(line, tuning));
    const frets = content
      ? fretsOf({ tuning, measures: [{ id: newMeasureId(), ...content }] })
      : [];

    expect(frets[0]?.map((beat) => beat[0])).toEqual(
      parseNotes(line, tuning).measures[0]?.beats.map(
        ({ notes: [note] }) => note && { string: note.string, fret: note.fret },
      ),
    );
  });

  test("the render projection is @svjeez/tab's score, chords on the beats they fall on", () => {
    const piece = ok(pieceFromText("@Am q 5/6 r @Dm7 h 5/5 | q 7/4 r r r |"));
    const { score, tuning, bpm } = renderOf(piece);

    expect(score.measures[0]?.beats.map((b) => b.chord)).toEqual(["Am", undefined, "Dm7"]);
    expect(score.measures[1]?.beats.map((b) => b.chord)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(score.measures[1]?.beats[0]?.notes).toEqual([{ string: 4, fret: 7 }]);
    expect(tuning).toEqual(["E", "B", "G", "D", "A", "E"]);
    expect(bpm).toBe(100);
    // The chord holds across the barline.
    const second = piece.measures[1];

    expect(second && harmonyAt(piece, { measure: second.id, at: "end" })?.chord).toBe("Dm7");
  });

  test("a pitch the tuning can't reach is refused by an edit and left out of the render after a retune", () => {
    const piece = ok(pieceFromText("q 0/6 r r r |"));
    const id = piece.measures[0]!.id;
    const low = { duration: { value: 4 as const, dots: 0 }, notes: [{ pitch: 30 }] };

    expect(
      Result.isFailure(apply(piece, { _tag: "ReplaceBeats", measure: id, beats: [low] })),
    ).toBe(true);
    const higher = ok(apply(piece, { _tag: "SetProps", tuning: [64, 59, 55, 50, 45, 42] }));

    expect(renderOf(higher).score.measures[0]?.beats[0]?.notes).toEqual([]);
  });
});
