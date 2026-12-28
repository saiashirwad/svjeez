import { describe, expect, test } from "bun:test";
import { chordNamed, keyNamed, parse } from "@svjeez/tab";
import { dots, harmonyOf, scaleOf } from "./dots.ts";

const STANDARD = ["E", "B", "G", "D", "A", "E"];
const FOURTHS = ["F", "C", "G", "D", "A", "E"];
const at = (list: ReturnType<typeof dots>, string: number, fret: number) =>
  list.find((dot) => dot.string === string && dot.fret === fret);

describe("dots", () => {
  const notes = [
    { string: 3, fret: 5 },
    { string: 1, fret: "x" as const },
    { string: 6, fret: 3 },
  ];

  test("off shows nothing", () => {
    expect(
      dots({ tuning: STANDARD, notes, chord: undefined, key: undefined, mode: "off" }),
    ).toEqual([]);
  });

  test("notes mode shows only the beat's notes, named by degree over the chord", () => {
    const list = dots({
      tuning: STANDARD,
      notes,
      chord: chordNamed("Dm7"),
      key: undefined,
      mode: "notes",
    });

    expect(list).toHaveLength(2);
    // 5th fret of the G string is C: the b7 of Dm7. 3rd fret of the low E is G: the 4.
    expect(at(list, 3, 5)).toMatchObject({ kind: "beat", label: "b7" });
    expect(at(list, 6, 3)).toMatchObject({ kind: "beat", label: "4" });
  });

  test("without a chord a note is named", () => {
    const list = dots({ tuning: STANDARD, notes, chord: undefined, key: undefined, mode: "notes" });

    expect(at(list, 3, 5)?.label).toBe("C");
  });

  test("chord tones fill the neck, with the beat's notes drawn over them", () => {
    const list = dots({
      tuning: STANDARD,
      notes: [{ string: 5, fret: 5 }],
      chord: chordNamed("Dm7"),
      key: undefined,
      mode: "chord",
    });
    const tones = list.filter((dot) => dot.kind === "tone");

    expect(at(list, 5, 5)).toMatchObject({ kind: "beat", label: "R" });
    // D F A C: every dot is one of them; the low E string has F at 1, A at 5, C at 8, D at 10.
    expect(tones.every((dot) => ["R", "b3", "5", "b7"].includes(dot.label))).toBe(true);
    expect(at(list, 6, 1)).toMatchObject({ kind: "tone", label: "b3" });
    expect(at(list, 6, 10)).toMatchObject({ kind: "tone", label: "R", root: true });
    expect(list.filter((dot) => dot.string === 6 && dot.fret === 5)).toHaveLength(1);
    expect(list.every((dot) => dot.fret >= 0 && dot.fret <= 15)).toBe(true);
  });

  test("all fourths: the same pitch sits a fourth over on the next string", () => {
    const list = dots({
      tuning: FOURTHS,
      notes: [],
      chord: chordNamed("C7"),
      key: undefined,
      mode: "chord",
    });

    // Strings are F C G D A E from the top: open C (string 2) is the root, open E (string 6) the 3.
    expect(at(list, 2, 0)).toMatchObject({ label: "R", root: true });
    expect(at(list, 6, 0)).toMatchObject({ label: "3" });
    // The root again a fourth up the neck: fret 5 of the G string is C.
    expect(at(list, 3, 5)).toMatchObject({ label: "R" });
    expect(at(list, 1, 0)).toBeUndefined();
  });

  test("a note on the 16th fret or a dead note is left off", () => {
    const list = dots({
      tuning: STANDARD,
      notes: [{ string: 1, fret: 17 }],
      chord: undefined,
      key: undefined,
      mode: "notes",
    });

    expect(list).toEqual([]);
  });

  test("scale mode follows the chord's quality, or the key when there is one", () => {
    expect(scaleOf(chordNamed("G7"), undefined)?.name).toBe("mixolydian");
    expect(scaleOf(chordNamed("Dm7"), undefined)?.name).toBe("dorian");
    expect(scaleOf(chordNamed("Bm7b5"), undefined)?.name).toBe("locrian");
    expect(scaleOf(chordNamed("Dm7"), keyNamed("C"))?.name).toBe("major");
    expect(scaleOf(undefined, undefined)).toBeUndefined();

    const list = dots({
      tuning: STANDARD,
      notes: [],
      chord: chordNamed("G7"),
      key: undefined,
      mode: "scale",
    });

    // On the low E string: fret 3 is G, 1 is F, 5 is A; fret 6 is Bb, which G mixolydian lacks.
    expect(at(list, 6, 3)).toMatchObject({ label: "R", kind: "tone", root: true });
    expect(at(list, 6, 1)).toMatchObject({ label: "b7", kind: "tone" });
    expect(at(list, 6, 5)).toMatchObject({ label: "2", kind: "scale" });
    expect(at(list, 6, 6)).toBeUndefined();
  });

  test("scale mode in a key labels by scale degree", () => {
    const list = dots({
      tuning: STANDARD,
      notes: [],
      chord: chordNamed("Dm7"),
      key: keyNamed("C"),
      mode: "scale",
    });

    expect(at(list, 5, 3)).toMatchObject({ label: "1", root: true });
    expect(at(list, 5, 2)).toMatchObject({ label: "7" });
    expect(at(list, 5, 2)?.kind).toBe("scale");
  });

  test("scale mode with no chord or key shows only the beat", () => {
    const list = dots({
      tuning: STANDARD,
      notes: [{ string: 1, fret: 0 }],
      chord: undefined,
      key: undefined,
      mode: "scale",
    });

    expect(list).toHaveLength(1);
  });
});

describe("harmonyOf", () => {
  const score = parse("@Dm7 q 5/5 5/4 | @G7 5/3 @- 5/2 @key:C 5/1");

  test("a beat's own marker is in effect at it", () => {
    expect(harmonyOf(score, 0).chord?.name).toBe("Dm7");
    expect(harmonyOf(score, 1).chord?.name).toBe("Dm7");
    expect(harmonyOf(score, 2).chord?.name).toBe("G7");
    expect(harmonyOf(score, 3).chord).toBeUndefined();
    expect(harmonyOf(score, 4).key?.name).toBe("C");
    expect(harmonyOf(score, 3).key).toBeUndefined();
  });

  test("a symbol that doesn't read is none", () => {
    const score = {
      measures: [{ beats: [{ duration: 4 as const, dots: 0, notes: [], chord: "Xyz" }] }],
    };

    expect(harmonyOf(score, 0).chord).toBeUndefined();
  });
});
