import { describe, expect, test } from "bun:test";
import { format, nameOf, parse, parseNotes, soundOf, tuningPitches } from "../src/index.ts";

const STANDARD = tuningPitches(["E", "B", "G", "D", "A", "E"]);
const FOURTHS = tuningPitches(["F", "C", "G", "D", "A", "E"]);

/** What a score sounds, beat by beat, as note names. */
const soundsOf = (text: string, open: ReadonlyArray<number>) =>
  parse(text).measures.flatMap((m) =>
    m.beats.map((b) => b.notes.map((n) => nameOf(soundOf(open, n.string, n.fret) ?? 0)).join("+")),
  );

describe("tuning", () => {
  test("all fourths gets its octaves from the highest string down", () => {
    expect(tuningPitches(["F", "C", "G", "D", "A", "E"]).map((p) => nameOf(p))).toEqual([
      "F4",
      "C4",
      "G3",
      "D3",
      "A2",
      "E2",
    ]);
  });
});

describe("parseNotes", () => {
  const lick = "@Dm7 e D4 F4 A4 C5 E5 C5 A4 F4 | @G7 e F4 B4 D5 F5 E5 D5 B4 G4 |";

  test("the same pitches sound the same in any tuning", () => {
    for (const open of [STANDARD, FOURTHS]) {
      const names = lick
        .split(/\s+/)
        .filter((t) => /^[A-G]\d$/.test(t))
        .map((t) => t);
      expect(soundsOf(format(parseNotes(lick, open)), open)).toEqual(names);
    }
  });

  test("fingers for the tuning it is given", () => {
    expect(format(parseNotes("q A4", STANDARD))).toBe("q 5/1 |");
    expect(format(parseNotes("q A4", FOURTHS))).toBe("q 4/1 |");
  });

  test("keeps durations, rests, markers and chords", () => {
    const text = format(parseNotes("@Am7 h. A2+E3+G3 r | q. C4 e D4 h E4 |", STANDARD));
    expect(text).toBe(format(parse(text)));
    expect(parse(text).measures[0]?.beats[0]?.chord).toBe("Am7");
    expect(parse(text).measures[0]?.beats.map((b) => b.notes.length)).toEqual([3, 0]);
    expect(parse(text).measures[1]?.beats.map((b) => b.dots)).toEqual([1, 0, 0]);
  });

  test("a tuplet and a tie come through", () => {
    const score = parseNotes("3{ e C4 D4 E4 } q -E4 |", STANDARD);
    expect(score.measures[0]?.beats[0]?.tuplet).toEqual({ count: 3, in: 2 });
    expect(score.measures[0]?.beats[3]?.notes[0]?.tied).toBe(true);
  });

  test("follows the hand: close notes stay close", () => {
    const frets = (parseNotes("q C5 D5 E5 F5 |", STANDARD).measures[0]?.beats ?? []).map((b) =>
      Number(b.notes[0]?.fret),
    );
    expect(Math.max(...frets) - Math.min(...frets)).toBeLessThanOrEqual(5);
  });

  test("a line in a hand's reach stays in a position", () => {
    for (const open of [STANDARD, FOURTHS]) {
      const beats = parseNotes(lick, open).measures.flatMap((m) => m.beats);
      const frets = beats.map((b) => Number(b.notes[0]?.fret));

      // Eight notes over an octave and a bit, and the hand moves no more than a position's width at a time.
      expect(Math.max(...frets) - Math.min(...frets)).toBeLessThanOrEqual(9);
    }
  });

  test("near pulls the first beat to a position", () => {
    const fret = parseNotes("q A4", STANDARD, { near: 12 }).measures[0]?.beats[0]?.notes[0];
    expect([fret?.string, fret?.fret]).toEqual([2, 10]);
    const low = parseNotes("q A3", STANDARD, { near: 12 }).measures[0]?.beats[0]?.notes[0];
    expect([low?.string, low?.fret]).toEqual([5, 12]);
  });

  test("strings keeps to the strings asked for", () => {
    const notes = parseNotes("q E3 A3 D4", STANDARD, { strings: [4, 6] }).measures[0]?.beats.map(
      (b) => b.notes[0]?.string,
    );
    expect(notes?.every((s) => s !== undefined && s >= 4 && s <= 6)).toBe(true);
  });

  test("a hammer-on stays on its string", () => {
    const [a, b] = parseNotes("q B3h C4 |", STANDARD, { near: 1 }).measures[0]?.beats ?? [];
    expect(a?.notes[0]?.to).toBe("slur");
    expect(a?.notes[0]?.string).toBe(b?.notes[0]?.string);
  });

  test("names every note that can't be played", () => {
    expect(() => parseNotes("q C2 | q C8 |", STANDARD)).toThrow(
      /C2 in measure 1[^]*C8 in measure 2/,
    );
    expect(() => parseNotes("q C4+C#4+D4+D#4+E4+F4+F#4 |", STANDARD)).toThrow(/can't be played/);
  });

  test("rejects a note without an octave", () => {
    expect(() => parseNotes("q D4 Q |", STANDARD)).toThrow(/"Q"/);
  });
});
