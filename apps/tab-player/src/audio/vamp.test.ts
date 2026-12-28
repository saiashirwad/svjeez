import { describe, expect, test } from "bun:test";
import { chordNamed, classOf } from "@svjeez/tab";
import { arrange } from "./band.ts";
import { scheduler } from "./scheduler.ts";
import type { Sink } from "./scheduler.ts";
import { BAND_PRESETS } from "./settings.ts";
import { chordAt, vampAfter, vampSong } from "./vamp.ts";
import { rootlessVoicings, shellOf } from "./voicing.ts";

const names = (pitches: ReadonlyArray<number>) => new Set(pitches.map(classOf));

describe("vampSong", () => {
  test("is one four-beat bar of the chord at the tempo, with its pad and root", () => {
    const song = vampSong("Dm7", 120);

    expect(song?.duration).toBeCloseTo(2);
    expect(song?.grid.quarter).toBeCloseTo(0.5);
    expect(song?.chords.map(({ at, end }) => [at, end])).toEqual([[0, 2]]);
    expect(song?.events.map((event) => event.kind)).toEqual(["pad", "bass"]);
    expect(song?.events.find((event) => event.kind === "bass")).toMatchObject({ pitch: 36 + 2 });
  });

  test("names no song for a symbol that is no chord", () => {
    expect(vampSong("Hello", 120)).toBeUndefined();
  });

  test("the pad holds the symbol's tensions", () => {
    const pad = vampSong("Dmaj7#11", 100)?.events.find((event) => event.kind === "pad");

    expect(pad && names(pad.pitches)).toEqual(new Set([2, 6, 9, 1, 8]));
  });

  test("a band comps it in a bar, over the tensions, with a walking bass and drums", () => {
    const song = vampSong("A7#9b13", 120);
    const jazz = BAND_PRESETS.find((preset) => preset.id === "jazz")?.band;
    const arranged = song && jazz && arrange(song, jazz);
    const comp = arranged?.events.filter((event) => event.kind === "comp") ?? [];
    const kinds = new Set(arranged?.events.map((event) => event.kind));

    expect(kinds).toEqual(new Set(["comp", "bass", "drum"]));
    expect(comp.every((event) => event.at < (song?.duration ?? 0))).toBe(true);

    for (const event of comp) {
      // The third, the seventh and the altered tensions: C#, G, C and F.
      expect(names(event.pitches)).toEqual(new Set([1, 7, 0, 5]));
    }
  });

  test("loops bar after bar with no gap at the bar line", () => {
    const song = vampSong("Dm7", 120);
    const played: Array<{ kind: string; when: number }> = [];
    const sink: Sink = {
      play: (event, when) => played.push({ kind: event.kind, when }),
      silence: () => undefined,
      unschedule: () => undefined,
    };
    let clock = 0;
    const plan = scheduler(sink, () => clock);
    plan.load(song);
    plan.sync({ time: 0, playing: true, rate: 1, loop: [0, song?.duration ?? 0] });

    for (; clock < 9.2; clock += 0.025) {
      plan.tick();
    }
    const pads = played.flatMap(({ kind, when }) => (kind === "pad" ? [when] : []));

    expect(pads.length).toBeGreaterThanOrEqual(5);

    for (const [index, when] of pads.entries()) {
      expect(when).toBeCloseTo(index * 2, 3);
    }
  });

  test("a faster tempo shortens the bar on the audio clock", () => {
    const song = vampSong("Dm7", 120);
    const played: Array<number> = [];
    const sink: Sink = {
      play: (event, when) => event.kind === "pad" && played.push(when),
      silence: () => undefined,
      unschedule: () => undefined,
    };
    let clock = 0;
    const plan = scheduler(sink, () => clock);
    plan.load(song);
    plan.sync({ time: 0, playing: true, rate: 2, loop: [0, song?.duration ?? 0] });

    for (; clock < 3.1; clock += 0.025) {
      plan.tick();
    }

    expect(played.slice(0, 4).map((when) => Math.round(when * 100) / 100)).toEqual([0, 1, 2, 3]);
  });
});

const shell = (symbol: string) => names(shellOf(chordNamed(symbol)));

describe("tensions in the comping voicing", () => {
  test("a plain chord keeps its third, fifth, seventh and ninth", () => {
    expect(shell("Dm7")).toEqual(new Set([5, 9, 0, 4]));
  });

  test("a sharp eleventh stands in for the fifth, an eleventh takes the ninth", () => {
    expect(shell("Dmaj7#11")).toEqual(new Set([6, 1, 8, 4]));
    expect(shell("Bm11")).toEqual(new Set([2, 9, 1, 4]));
  });

  test("every inversion spells the shell", () => {
    const chord = chordNamed("A7#9b13");

    for (const voicing of rootlessVoicings(chord)) {
      expect(names(voicing)).toEqual(shell("A7#9b13"));
    }
  });
});

describe("chordAt", () => {
  const beats = [{ chord: "Dm7" }, {}, { chord: "-" }, {}, { chord: "G7" }, {}];

  test("is the chord written at or before the beat, and where", () => {
    expect(chordAt(beats, 0)).toEqual({ symbol: "Dm7", beat: 0 });
    expect(chordAt(beats, 1)).toEqual({ symbol: "Dm7", beat: 0 });
    expect(chordAt(beats, 5)).toEqual({ symbol: "G7", beat: 4 });
  });

  test("a dash ends the chord, and a tab with none has none", () => {
    expect(chordAt(beats, 3)).toBeUndefined();
    expect(chordAt([{}, {}], 1)).toBeUndefined();
  });
});

describe("vampAfter", () => {
  const dm7 = { symbol: "Dm7", beat: 0 };
  const g7 = { symbol: "G7", beat: 4 };

  test("starts, switches and stops", () => {
    expect(vampAfter(null, dm7)).toEqual(dm7);
    expect(vampAfter(dm7, g7)).toEqual(g7);
    expect(vampAfter(g7, g7)).toBeNull();
  });

  test("the same symbol at another place moves the vamp there", () => {
    expect(vampAfter(dm7, { symbol: "Dm7", beat: 8 })).toEqual({ symbol: "Dm7", beat: 8 });
  });
});
