import { describe, expect, test } from "bun:test";
import { phraseSong } from "./phrase.ts";

describe("a phrase as a song", () => {
  test("an empty phrase is none", () => {
    expect(phraseSong([], 100)).toBeUndefined();
  });

  test("steps sound at their quarter notes, held to the next, the last one ringing out", () => {
    const song = phraseSong(
      [
        { at: 0, pitches: [50] },
        { at: 2, pitches: [53] },
      ],
      120,
    );

    expect(song?.events.map(({ at }) => at)).toEqual([0, 1]);
    expect(song?.events.map((event) => (event.kind === "note" ? event.length : 0))).toEqual([
      1, 1.5,
    ]);
    expect(song?.duration).toBe(2.5);
  });

  test("a chord is struck low to high", () => {
    const song = phraseSong([{ at: 0, pitches: [64, 50, 57] }], 100);
    const notes = song?.events.flatMap((event) => (event.kind === "note" ? [event] : [])) ?? [];

    expect(notes.map(({ pitch }) => pitch)).toEqual([50, 57, 64]);
    expect(notes[0]?.at).toBe(0);
    expect(notes[2]?.at).toBeGreaterThan(notes[1]?.at ?? 1);
  });
});
