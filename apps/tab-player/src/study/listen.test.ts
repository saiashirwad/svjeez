import { describe, expect, test } from "bun:test";
import { chordNamed } from "@svjeez/tab";
import { guideLines, scalesOf } from "./harmony.ts";
import { phraseSong } from "../audio/phrase.ts";
import { chordPhrase, guidePhrase, scalePhrase } from "./listen.ts";

describe("what the study view plays", () => {
  const chord = chordNamed("Bm11");

  test("the chord is one step of its voicing", () => {
    const [step, ...rest] = chordPhrase(chord);

    expect(rest).toEqual([]);
    expect(step?.pitches.map((pitch) => pitch % 12).toSorted((a, b) => a - b)).toEqual(
      [...new Set([...chord.tones, ...chord.tensions])].toSorted((a, b) => a - b),
    );
  });

  test("the scale climbs from the root to its octave inside the 5th position", () => {
    const pitches = scalePhrase(chord, scalesOf(chord)[0] ?? { name: "", steps: [] }).flatMap(
      (step) => step.pitches,
    );

    expect(pitches[0] ? pitches[0] % 12 : -1).toBe(chord.root);
    expect(pitches.at(-1)).toBe((pitches[0] ?? 0) + 12);
    expect(pitches.every((pitch, at) => at === 0 || pitch > (pitches[at - 1] ?? 0))).toBe(true);
    expect(Math.min(...pitches)).toBeGreaterThanOrEqual(45);
    expect(Math.max(...pitches)).toBeLessThanOrEqual(72);
  });

  test("a guide line moves each tone to its target by the shortest way", () => {
    const [first, second] = guidePhrase(guideLines(chord, chordNamed("Gmaj7#11")));

    expect(first?.pitches.map((pitch) => pitch % 12)).toEqual([2, 7 + 2]);
    expect(second?.pitches.map((pitch, at) => Math.abs(pitch - (first?.pitches[at] ?? 0)))).toEqual(
      [4, 2],
    );
  });

  test("each phrase reaches the engine as a song with one note event per pitch struck", () => {
    const scale = scalePhrase(chord, scalesOf(chord)[0] ?? { name: "", steps: [] });
    const guide = guidePhrase(guideLines(chord, chordNamed("Gmaj7#11")));

    for (const phrase of [chordPhrase(chord), scale, guide]) {
      const song = phraseSong(phrase, 96);

      expect(song?.events.length).toBe(phrase.reduce((sum, step) => sum + step.pitches.length, 0));
      expect(song?.events.every((event) => event.kind === "note")).toBe(true);
    }
  });

  test("none to play is an empty phrase", () => {
    expect(guidePhrase([])).toEqual([]);
  });
});
