import { describe, expect, test } from "bun:test";
import { parse } from "@svjeez/tab";
import { analyze } from "./analyze.ts";

const FOURTHS = ["F", "C", "G", "D", "A", "E"];

describe("analyze", () => {
  const score = parse("@key:C @Dm7 q 3/2 1/1 | @G7 q 3/1 0/2 | q 2/3 | @Dm7 q 0/4 |");

  test("names pitches, degrees and the harmony in effect", () => {
    const { open, measures } = analyze(score, ["E", "B", "G", "D", "A", "E"], 1, 2);
    expect(open).toEqual(["E4", "B3", "G3", "D3", "A2", "E2"]);
    expect(measures.map((m) => m.m)).toEqual([1, 2]);
    expect(measures[0]?.beats[0]).toMatchObject({
      beat: 0,
      at: 0,
      dur: "q",
      chord: "Dm7",
      tones: ["D", "F", "A", "C"],
      key: "C",
      notes: [{ s: 2, f: 3, p: "D4", midi: 62, deg: "R", sd: "2" }],
    });
    expect(measures[0]?.beats[1]?.notes[0]).toMatchObject({ p: "F4", deg: "b3", sd: "4" });
    // The chord stays on its beats; its tones and the key only where they start.
    expect(measures[0]?.beats[1]).not.toHaveProperty("tones");
    expect(measures[1]?.beats[0]).toMatchObject({ chord: "G7", tones: ["G", "B", "D", "F"] });
  });

  test("uses the tuning it is given", () => {
    const { measures } = analyze(score, FOURTHS, 1, 1);
    expect(measures[0]?.beats[0]?.notes[0]).toMatchObject({ p: "Eb4", midi: 63, deg: "b2" });
  });

  test("carries the chord across measures and spells Gm with a flat", () => {
    const { measures } = analyze(
      parse("@Gm7 q 3/1 | q 0/1 |"),
      ["E", "B", "G", "D", "A", "E"],
      2,
      2,
    );
    expect(measures[0]?.beats[0]).toMatchObject({ chord: "Gm7", notes: [{ p: "E4", deg: "6" }] });
    const flat = analyze(parse("@Gm7 q 6/1 |"), ["E", "B", "G", "D", "A", "E"], 1, 1);
    expect(flat.measures[0]?.beats[0]?.notes[0]?.p).toBe("Bb4");
  });

  test("stops at 32 measures", () => {
    const long = parse(Array.from({ length: 40 }, () => "q 0/1 |").join("\n"));
    const result = analyze(long, ["E", "B", "G", "D", "A", "E"], 1, 40);
    expect(result.measures).toHaveLength(32);
    expect(result.truncated).toContain("33");
  });
});
