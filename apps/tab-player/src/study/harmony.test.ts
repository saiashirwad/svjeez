import { describe, expect, test } from "bun:test";
import { chordNamed, parse, pitchOf } from "@svjeez/tab";
import {
  alternativesOf,
  approachOf,
  readingOf,
  degreeLabel,
  degreeName,
  guideMotion,
  intervalName,
  lineOf,
  momentsOf,
  roleOf,
  guideLines,
  nearestSpots,
  scalesOf,
  spellingOf,
  spotsOf,
  stepName,
  triadGroups,
} from "./harmony.ts";

const FOURTHS = ["F", "C", "G", "D", "A", "E"];
const chord = chordNamed;
const pitch = (name: string) => pitchOf(name);

describe("degrees", () => {
  test("count from the chord's root and name extensions as the chord does", () => {
    const d = chord("Dmaj7#11");

    expect(degreeLabel(pitch("D3"), d)).toBe("R");
    expect(degreeLabel(pitch("E3"), d)).toBe("9");
    expect(degreeLabel(pitch("G#3"), d)).toBe("#11");
    expect(degreeLabel(pitch("B3"), d)).toBe("13");
    expect(degreeLabel(pitch("C#4"), d)).toBe("7");
  });

  test("a bare triad keeps the plain names", () => {
    const c = chord("C");

    expect([1, 2, 5, 6, 8, 9].map((s) => degreeName(s, c))).toEqual([
      "b2",
      "2",
      "4",
      "b5",
      "b6",
      "6",
    ]);
  });

  test("a dominant's altered tensions", () => {
    const a = chord("A7#9b13");

    expect(degreeLabel(pitch("C4"), a)).toBe("#9");
    expect(degreeLabel(pitch("F4"), a)).toBe("b13");
    expect(degreeLabel(pitch("Bb4"), a)).toBe("b9");
  });
});

describe("function", () => {
  test("tone, tension or outside", () => {
    const d = chord("Dmaj7#11");

    expect(roleOf(pitch("F#3"), d)).toBe("tone");
    expect(roleOf(pitch("G#3"), d)).toBe("tension");
    expect(roleOf(pitch("E3"), d)).toBe("tension");
    expect(roleOf(pitch("F3"), d)).toBe("outside");
  });

  test("the chord-scale makes tensions of notes the symbol doesn't name", () => {
    expect(roleOf(pitch("G3"), chord("Dmaj7"))).toBe("tension");
    expect(roleOf(pitch("G#3"), chord("Bm7"))).toBe("tension");
    expect(roleOf(pitch("G3"), chord("Bm7"))).toBe("tension");
    expect(roleOf(pitch("D#3"), chord("Bm7"))).toBe("outside");
  });
});

describe("chord spelling and guide tones", () => {
  test("spells tones and tensions with degrees", () => {
    expect(spellingOf(chord("Bm11")).map((s) => `${s.name}:${s.degree}`)).toEqual([
      "B:R",
      "C#:9",
      "D:b3",
      "E:11",
      "F#:5",
      "A:b7",
    ]);
  });

  test("a ii–V moves the 7th to the 3rd and the 3rd to the 7th", () => {
    expect(guideMotion(chord("Bm11"), chord("E7"))).toEqual([
      { from: "D", to: "D" },
      { from: "A", to: "G#" },
    ]);
  });
});

describe("intervals", () => {
  test("in words", () => {
    expect(intervalName(60, 63)).toBe("up a minor 3rd");
    expect(intervalName(60, 55)).toBe("down a perfect 4th");
    expect(intervalName(60, 60)).toBe("repeated");
  });
});

/** A score of single notes, a quarter each, over one chord, in the tuning of fourths. */
const lineOver = (symbol: string, frets: ReadonlyArray<readonly [string: number, fret: number]>) =>
  lineOf(momentsOf(parse(`q @${symbol} ${frets.map(([s, f]) => `${f}/${s}`).join(" ")}`), FOURTHS));

describe("lines", () => {
  test("a chord marker carries to the beats after it", () => {
    const moments = momentsOf(parse("q @Bm7 7/6 | q 2/5"), FOURTHS);

    expect(moments.map((m) => m.chord?.name)).toEqual(["Bm7", "Bm7"]);
    expect(moments[0]?.notes[0]).toMatchObject({ degree: "R", role: "tone" });
  });
});

describe("approach notes", () => {
  test("an outside note a half step under a chord tone approaches it", () => {
    // String 4 is D: fret 3 is F, a half step under F#, the 3rd of D major.
    const line = lineOver("D", [
      [4, 3],
      [4, 4],
    ]);

    expect(line.map((p) => p.role)).toEqual(["outside", "tone"]);
    const [first, second] = line;

    expect(first && approachOf(first, second)).toEqual({
      target: "3rd",
      text: "chromatic approach into the 3rd of D",
    });
    expect(second && approachOf(second, undefined)).toBeUndefined();
  });
});

describe("triad groups", () => {
  test("three notes of E major over D name what they imply", () => {
    // Strings 4, 3, 2 are D, G, C: frets chosen for E (D+2), G# (G+1), B (C+... ) as below.
    const line = lineOver("Dmaj7", [
      [4, 2],
      [3, 1],
      [2, 11],
    ]);
    const [group] = triadGroups(line);

    expect(line.map((p) => p.pitch % 12)).toEqual([4, 8, 11]);
    expect(group).toMatchObject({
      from: 0,
      to: 2,
      triad: "E",
      label: "E triad over Dmaj7 → 9 · #11 · 13",
      degrees: ["9", "#11", "13"],
    });
  });

  test("two notes are no group", () => {
    expect(
      triadGroups(
        lineOver("Dmaj7", [
          [4, 2],
          [3, 1],
        ]),
      ),
    ).toEqual([]);
  });

  test("a run goes on as long as it keeps to the triad", () => {
    const line = lineOver("Dmaj7", [
      [4, 2],
      [3, 1],
      [2, 11],
      [3, 1],
      [4, 2],
      [4, 3],
    ]);

    expect(triadGroups(line).map(({ from, to }) => [from, to])).toEqual([[0, 4]]);
  });
});

describe("alternative fingerings", () => {
  test("frets 2 to 12, no top string, none open, not the note itself", () => {
    const played = lineOver("Bm7", [[3, 4]])[0];
    const found = played ? alternativesOf(played, FOURTHS) : [];

    expect(found.length).toBeGreaterThan(0);
    expect(found.length).toBeLessThanOrEqual(3);

    for (const spot of found) {
      expect(spot.string).not.toBe(1);
      expect(spot.fret).toBeGreaterThanOrEqual(2);
      expect(spot.fret).toBeLessThanOrEqual(12);
      expect(spot.string === 3 && spot.fret === 4).toBe(false);
    }
  });
});

const names = (symbol: string) => scalesOf(chord(symbol)).map(({ name }) => name);

const played = (frets: ReadonlyArray<readonly [number, number]>) =>
  lineOver("Bm11", frets).map(({ pitch: p }) => ({ pitch: p, weight: 1 }));
const one = (pitch: number, weight: number) => ({ pitch, weight });

describe("candidate scales", () => {
  test("only scales holding every pitch class the symbol names", () => {
    expect(names("Dmaj7#11")).toEqual(["Lydian"]);
    expect(names("Bm11")).toEqual(["Dorian", "Aeolian"]);
    expect(names("Bm11")).not.toContain("melodic minor");
    expect(names("F#7#9")).toEqual(expect.arrayContaining(["altered", "half-whole diminished"]));
    expect(names("F#7#9")).not.toContain("Mixolydian");
    expect(names("A13")[0]).toBe("Mixolydian");
    expect(names("A13")).not.toContain("altered");
  });

  test("the catalogue breaks a tie, so the common scale is first", () => {
    expect(names("Cmaj7")[0]).toBe("Ionian");
    expect(names("C7")[0]).toBe("Mixolydian");
    expect(names("Bm7")[0]).toBe("Dorian");
    expect(names("Bm7b5")[0]).toBe("Locrian");
  });

  test("none repeats, and at most four are offered", () => {
    for (const symbol of ["Bm11", "Cmaj7", "G7", "Bm7b5", "Cdim7", "Caug", "Csus4", "C"]) {
      expect(new Set(names(symbol)).size).toBe(names(symbol).length);
      expect(names(symbol).length).toBeLessThanOrEqual(4);
    }
  });

  test("the notes played rank them, and a note only one explains marks it as implied", () => {
    // String 3 is G: its open note is the b6 of B minor, fret 1 its 6th.
    const b6 = played([
      [3, 0],
      [3, 2],
      [3, 4],
    ]);
    const dorian = played([
      [3, 1],
      [3, 2],
      [3, 4],
    ]);

    expect(scalesOf(chord("Bm11"), b6).map(({ name }) => name)).toEqual(["Aeolian", "Dorian"]);
    expect(scalesOf(chord("Bm11"), b6).map(({ implied }) => implied)).toEqual([true, false]);
    expect(scalesOf(chord("Bm11"), dorian).map(({ implied }) => implied)).toEqual([true, false]);
    expect(scalesOf(chord("Bm11"), dorian)[0]?.name).toBe("Dorian");
    expect(scalesOf(chord("Dmaj7#11"), b6).map(({ implied }) => implied)).toEqual([false]);
  });

  test("longer notes weigh more", () => {
    expect(scalesOf(chord("Bm11"), [one(68, 3), one(67, 1)])[0]?.name).toBe("Dorian");
    expect(scalesOf(chord("Bm11"), [one(68, 1), one(67, 3)])[0]?.name).toBe("Aeolian");
  });
});

describe("guide lines and neck spots", () => {
  test("a guide line names its tone and both ends", () => {
    const [third, seventh] = guideLines(chord("Bm11"), chord("Gmaj7#11"));

    expect(third).toMatchObject({ tone: "3rd", fromName: "D", toName: "F#" });
    expect(seventh).toMatchObject({ tone: "7th", fromName: "A", toName: "B" });
  });

  test("spots lie in frets 2 to 12 and sound the classes asked for", () => {
    const spots = spotsOf([2], FOURTHS);

    expect(spots.length).toBeGreaterThan(0);
    expect(spots.every(({ fret, pitch: p }) => fret >= 2 && fret <= 12 && p % 12 === 2)).toBe(true);
  });

  test("the nearest hop between two classes is short", () => {
    const hop = nearestSpots(2, 6, FOURTHS);

    expect(hop).toBeDefined();
    expect(Math.abs((hop?.from.fret ?? 0) - (hop?.to.fret ?? 99))).toBeLessThanOrEqual(2);
  });

  test("steps in short", () => {
    expect(stepName(57, 61)).toBe("up a M3");
    expect(stepName(62, 55)).toBe("down a P5");
    expect(stepName(50, 50)).toBe("repeated");
  });
});

describe("a picked note's reading", () => {
  test("says what it is, where it goes and where it came from", () => {
    const [first, second, third] = lineOver("Bm11", [
      [3, 4],
      [3, 5],
      [3, 7],
    ]);
    const reading = second && readingOf(second, first, third);

    expect(reading).toMatchObject({
      degree: "b9",
      chord: "Bm11",
      role: "outside",
      next: { step: "up a M2" },
      from: { step: "up a m2" },
    });
    expect(reading?.name).toMatch(/^C\d$/);
    expect(first && readingOf(first, undefined, second).from).toBeUndefined();
  });
});
