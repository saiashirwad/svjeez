import { format, parse } from "@svjeez/tab";
import { describe, expect, test } from "bun:test";
import { Result } from "effect";
import { applyAll, replacing } from "./ops.ts";
import { harmonyAt, spanOfMeasures } from "./piece.ts";
import { ok } from "./testing.ts";
import { formatText, pieceFromChanges, pieceFromText, readNotes, readText } from "./text.ts";

/** Older tab text: note values carry across barlines, as do chords. */
const OLD = `@key:G @G q 3/6 0/5 0/4 0/3 | @Em7 e 2/5 2/4 0/3 0/2 q 0/6 h r |
3{ e 5/1 7/1 8/1 } q 7/2h 5/2 (5)/3 | @C x/5 <12>/2 7/3b 7/3b.5 |
@width:1.5 @- q 5/2~ -/2 @D7 0/4+2/3+1/2+2/1 r |`;

describe("the text lens", () => {
  test("old tab text reads into a piece and writes back as the same tab, every measure naming its value", () => {
    const piece = ok(pieceFromText(OLD));
    const text = formatText(piece) ?? "";

    expect(text).toBe(format(parse(OLD)).replace("@-", "@N.C."));
    expect(text.split("\n").every((line) => /^(@\S+ )*(\d+\{ )?[whqest]/.test(line))).toBe(true);
    expect(piece.measures[1]?.harmony).toEqual([{ at: { n: 0, d: 1 }, chord: "Em7" }]);
    expect(piece.measures[4]?.harmony.map((m) => m.chord)).toEqual(["N.C.", "D7"]);
    // Pitches, not frets: 3/6 in standard tuning is G2.
    expect(piece.measures[0]?.beats[0]?.notes[0]).toEqual({ pitch: 43, string: 6 });
  });

  test("text written by formatText reads back to the same measures", () => {
    const piece = ok(pieceFromText(OLD));
    const read = ok(readText(formatText(piece) ?? "", piece.tuning));

    expect(read).toEqual(piece.measures.map(({ id: _, ...content }) => content));
  });

  test("a replacement's measures read alone: no value or chord carries across a barline", () => {
    const failed = readText("q 5/3 r r r | 7/3 r r r |", [64, 59, 55, 50, 45, 40]);

    expect(Result.isFailure(failed) && failed.failure.message).toContain("Measure 2");
    const [, second] = ok(readText("@Am q 5/3 r r r | q 7/3 r r r |", [64, 59, 55, 50, 45, 40]));

    expect(second?.harmony).toEqual([]);
  });

  test("a span is written as its measures, opening with the harmony in effect", () => {
    const piece = ok(pieceFromText(OLD));
    const span = spanOfMeasures(piece, 2, 2);

    expect(span && formatText(piece, span)).toBe(
      "3{ @key:G @Em7 e 5/1 7/1 8/1 } q 7/2^ 5/2 (5)/3 |",
    );
  });

  test("writing a span back unchanged makes no ops; the restated harmony is not added as marks", () => {
    const piece = ok(pieceFromText(OLD));
    const span = spanOfMeasures(piece, 2, 3);
    const text = span ? (formatText(piece, span) ?? "") : "";
    const ids = [piece.measures[2]?.id, piece.measures[3]?.id].flatMap((id) => (id ? [id] : []));

    expect(ok(replacing(piece, ids, ok(readText(text, piece.tuning))))).toEqual([]);
  });

  test("an edit keeps the harmony after it: the next measure gets the chord it played under", () => {
    const piece = ok(pieceFromText("@C q 0/2 r r r | q 1/2 r r r | q 3/2 r r r |"));
    const first = piece.measures[0];
    const ops = ok(
      replacing(piece, first ? [first.id] : [], ok(readText("@F q 1/1 r r r |", piece.tuning))),
    );
    const after = ok(applyAll(piece, ops));
    const second = after.measures[1];

    expect(second && harmonyAt(after, { measure: second.id, at: { n: 0, d: 1 } })?.chord).toBe("C");
    expect(after.measures[0]?.harmony).toEqual([{ at: { n: 0, d: 1 }, chord: "F" }]);
  });

  test("the notes lens reads pitches and leaves them free to fret", () => {
    const [measure] = ok(readNotes("@Dm7 e D4 F4 A4 C5 E5 C5 A4 F4 |", [64, 59, 55, 50, 45, 40]));

    expect(measure?.beats.map((b) => b.notes[0]?.pitch)).toEqual([62, 65, 69, 72, 76, 72, 69, 65]);
    expect(measure?.beats.every((b) => b.notes[0]?.string === undefined)).toBe(true);
    expect(measure?.harmony).toEqual([{ at: { n: 0, d: 1 }, chord: "Dm7" }]);
  });

  test("a lead sheet becomes rhythm slashes under its chords", () => {
    const piece = ok(pieceFromChanges("key: C\n| Dm7 G7 | Cmaj7 | % |"));

    expect(formatText(piece)).toBe("@key:C @Dm7 h / @G7 / |\n@Cmaj7 w / |\n@Cmaj7 w / |");
    expect(piece.measures[0]?.harmony.map((m) => [m.at, m.chord])).toEqual([
      [{ n: 0, d: 1 }, "Dm7"],
      [{ n: 1, d: 2 }, "G7"],
    ]);
    expect(piece.measures.every((m) => m.beats.every((b) => b.slash === true))).toBe(true);
  });
});
