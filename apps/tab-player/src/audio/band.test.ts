import { describe, expect, test } from "bun:test";
import { chordNamed, classOf, parse, tabTimeline } from "@svjeez/tab";
import { font } from "svjeez";
import { fontFixture } from "../../../../fixtures/fonts.ts";
import { arrange, hitsOf, patternOf, slotsOf } from "./band.ts";
import { BASS_HIGH, BASS_LOW, twoFeelLine, walkingLine } from "./bassline.ts";
import type { Slot } from "./bassline.ts";
import { BAND_PRESETS, DEFAULT_BAND } from "./settings.ts";
import { songOf } from "./song.ts";
import type { BassEvent, CompEvent, DrumEvent } from "./song.ts";
import { swingBeat, swingTime } from "./swing.ts";
import { nearestRootless, rootlessVoicings, shellOf } from "./voicing.ts";

const face = font(await Bun.file(fontFixture("JetBrainsMono")).bytes());
const STANDARD = ["E", "B", "G", "D", "A", "E"];
/** Two measures a chord: Dm7 G7 Cmaj7 A7, one chord to a measure. Quarter notes at 120 bpm: 0.5 s. */
const CHANGES =
  "@Dm7 q 5/5 5/5 5/5 5/5 | @G7 q 3/6 3/6 3/6 3/6 | @Cmaj7 q 3/5 3/5 3/5 3/5 | @A7 q 0/5 0/5 0/5 0/5";

const songFor = (text: string) => {
  const timeline = tabTimeline({
    score: text,
    font: face,
    width: 800,
    colors: { line: "#8e8e93", ink: "#1d1d1f", muted: "#6e6e73", accent: "#e8751a" },
    tuning: STANDARD,
    play: { start: 0, bpm: 120 },
  });
  const song = songOf(timeline, parse(text), STANDARD);

  if (!song) {
    throw new Error("no song");
  }

  return song;
};

const slotOf = (symbol: string, beat: number, start: boolean): Slot => {
  const chord = chordNamed(symbol);

  return { chord, start, beat };
};

/** A bar of slots for each chord symbol, four beats each. */
const bars = (...symbols: ReadonlyArray<string>) =>
  symbols.flatMap((symbol) => [0, 1, 2, 3].map((beat) => slotOf(symbol, beat, beat === 0)));

describe("walking bass", () => {
  const progression = ["Dm7", "G7", "Cmaj7", "A7", "Dm7", "G7", "Cmaj7", "Cmaj7"];
  const line = walkingLine(bars(...progression));

  test("lands on the chord's root on beat one and stays between E1 and C3", () => {
    for (const [bar, symbol] of progression.entries()) {
      expect(classOf(line[bar * 4] ?? -1)).toBe(chordNamed(symbol).root);
    }
    for (const pitch of line) {
      expect(pitch).toBeGreaterThanOrEqual(BASS_LOW);
      expect(pitch).toBeLessThanOrEqual(BASS_HIGH);
    }
  });

  test("walks chord tones and approaches the next root by a step", () => {
    for (const [bar, symbol] of progression.entries()) {
      const chord = chordNamed(symbol);

      for (const beat of [1, 2]) {
        expect(chord.tones).toContain(classOf(line[bar * 4 + beat] ?? -1));
      }
      const next = line[(bar + 1) * 4];

      if (next !== undefined && bar < progression.length - 1) {
        const step = Math.abs((line[bar * 4 + 3] ?? 0) - next);
        expect(step === 1 || step === 2).toBe(true);
      }
    }
  });

  test("every other approach is chromatic, the rest scalar", () => {
    const steps = progression
      .slice(0, -1)
      .map((_, bar) => Math.abs((line[bar * 4 + 3] ?? 0) - (line[(bar + 1) * 4] ?? 0)));

    expect(steps.slice(0, 4)).toEqual([1, 2, 1, 2]);
  });

  test("a chord that lasts two beats walks root and approach; no chord, no note", () => {
    const slots = [
      slotOf("Cmaj7", 0, true),
      slotOf("Cmaj7", 1, false),
      slotOf("G7", 2, true),
      undefined,
    ];
    const walked = walkingLine(slots);

    expect(classOf(walked[0] ?? -1)).toBe(0);
    expect(Math.abs((walked[1] ?? 0) - (walked[2] ?? 0))).toBeLessThanOrEqual(2);
    expect(walked[3]).toBeUndefined();
  });

  test("a slash chord's bass note is the one walked to", () => {
    const walked = walkingLine([slotOf("C/E", 0, true)]);

    expect(classOf(walked[0] ?? -1)).toBe(4);
  });
});

describe("two-feel", () => {
  test("root on one, fifth on three", () => {
    const line = twoFeelLine(bars("Dm7"));

    expect(classOf(line[0] ?? -1)).toBe(2);
    expect(line[1]).toBeUndefined();
    expect((line[2] ?? 0) - (line[0] ?? 0)).toBe(7);
    expect(line[3]).toBeUndefined();
  });
});

describe("rootless voicings", () => {
  test("the shell is the third, fifth, seventh and ninth", () => {
    expect(shellOf(chordNamed("Cmaj7"))).toEqual([4, 7, 11, 2]);
    expect(shellOf(chordNamed("Dm7")).map(classOf)).toEqual([5, 9, 0, 4]);
    expect(shellOf(chordNamed("G7"))).toEqual([11, 2, 5, 9]);
  });

  test("drop-2 voicings are in the mid register, and have no root", () => {
    for (const voicing of rootlessVoicings(chordNamed("Cmaj7"))) {
      expect(voicing).toHaveLength(4);
      expect(Math.min(...voicing)).toBeGreaterThanOrEqual(48);
      expect(Math.max(...voicing)).toBeLessThanOrEqual(74);
      expect(voicing.map(classOf)).not.toContain(0);
      expect(new Set(voicing.map(classOf))).toEqual(new Set([4, 7, 11, 2]));
    }
  });

  test("a ii V I moves by small steps", () => {
    let voicing = nearestRootless(chordNamed("Dm7"), undefined);

    for (const symbol of ["G7", "Cmaj7", "A7"]) {
      const next = nearestRootless(chordNamed(symbol), voicing);
      const moved = next.reduce(
        (sum, pitch, index) => sum + Math.abs(pitch - (voicing[index] ?? pitch)),
        0,
      );

      expect(moved).toBeLessThanOrEqual(8);
      voicing = next;
    }
  });
});

describe("swing", () => {
  test("off-beat eighths move, nothing else does", () => {
    expect(swingBeat(0.5, 0)).toBe(0.5);
    expect(swingBeat(1.5, 0.67)).toBeCloseTo(1 + 2 / 3, 2);
    expect(swingBeat(3.5, 1)).toBeCloseTo(3.75);
    expect(swingBeat(2, 0.67)).toBe(2);
    expect(swingBeat(0.25, 0.67)).toBe(0.25);
    expect(swingBeat(0.75, 0.67)).toBe(0.75);
    expect(swingBeat(0.52, 0.67)).toBeCloseTo(0.52 + 0.1675);
  });

  test("time maps through the measure it is in, at the tab's tempo", () => {
    const grid = {
      quarter: 0.5,
      measures: [
        { start: 0, end: 2 },
        { start: 2, end: 4 },
      ],
    };

    expect(swingTime(grid, 0.25, 0.67)).toBeCloseTo(0.25 + 0.5 * 0.67 * 0.25);
    expect(swingTime(grid, 2.75, 0.67)).toBeCloseTo(2.75 + 0.5 * 0.67 * 0.25);
    expect(swingTime(grid, 0.5, 0.67)).toBe(0.5);
    expect(swingTime(grid, 0.25, 0)).toBe(0.25);
  });
});

describe("comping", () => {
  test("Charleston hits one and the and of two, and a chord change is never missed", () => {
    expect(hitsOf("swing", 0, 4, [], 4).map((hit) => hit.beat)).toEqual([0, 1.5]);
    expect(hitsOf("swing", 0, 4, [2], 2).map((hit) => hit.beat)).toEqual([0, 1.5, 2]);
    expect(hitsOf("swing", 3, 4, [], 4).map((hit) => hit.beat)).not.toEqual([0, 1.5]);
  });

  test("a bossa figure is syncopated and alternates measures", () => {
    expect(hitsOf("bossa", 0, 4, [], 4).map((hit) => hit.beat)).toEqual([0, 1.5, 3]);
    expect(hitsOf("bossa", 1, 4, [], 4).map((hit) => hit.beat)).toEqual([1.5, 2.5, 3.5]);
  });

  test("a ballad holds whole and half notes", () => {
    expect(hitsOf("ballad", 0, 4, [], 4).map((hit) => hit.beat)).toEqual([0]);
    expect(hitsOf("ballad", 1, 4, [], 4).map((hit) => hit.beat)).toEqual([0, 2]);
  });

  test("arranged, the stabs land on the chords' measures and swing's off-beat is late", () => {
    const song = songFor(CHANGES);
    const arranged = arrange(song, { comp: "swing", bass: "roots", drums: "off", swing: 0.67 });
    const stabs = arranged.events.filter((event): event is CompEvent => event.kind === "comp");

    expect(arranged.pads).toEqual([]);
    expect(arranged.events.some((event) => event.kind === "pad")).toBe(false);
    expect(stabs[0]?.at).toBe(0);
    expect(stabs[1]?.at).toBeCloseTo(0.5 * (1.5 + 0.67 * 0.25));
    expect(stabs[0]?.pitches.map(classOf).toSorted((a, b) => a - b)).toEqual([0, 4, 5, 9]);
  });

  test("a ballad rolls its chords low to high", () => {
    const song = songFor(CHANGES);
    const rolled = arrange(song, {
      comp: "ballad",
      bass: "roots",
      drums: "off",
      swing: 0,
    }).events.filter((event): event is CompEvent => event.kind === "comp");

    expect(rolled.slice(0, 4).map((note) => note.pitches.length)).toEqual([1, 1, 1, 1]);
    expect(rolled[1]?.at).toBeGreaterThan(rolled[0]?.at ?? 1);
    expect(rolled[0]?.pitches[0]).toBeLessThan(rolled[3]?.pitches[0] ?? 0);
  });
});

describe("band", () => {
  const song = songFor(CHANGES);

  test("the default band leaves the song as it is", () => {
    expect(arrange(song, DEFAULT_BAND)).toBe(song);
  });

  test("a walking bass is a note a beat, on the beat", () => {
    const arranged = arrange(song, { ...DEFAULT_BAND, bass: "walking", swing: 0.67 });
    const basses = arranged.events.filter((event): event is BassEvent => event.kind === "bass");

    expect(basses).toHaveLength(16);
    expect(basses.map((note) => note.at)).toEqual(basses.map((_, index) => index * 0.5));
    expect(classOf(basses[0]?.pitch ?? -1)).toBe(2);
    expect(slotsOf(song).filter(({ slot }) => slot?.start)).toHaveLength(4);
  });

  test("tab notes' off-beats swing; their on-beats don't", () => {
    const text = "q 5/5 e 5/5 5/5 q 5/5 5/5";
    const plain = songFor(text);
    const swung = arrange(plain, { ...DEFAULT_BAND, comp: "swing", swing: 0.67 });
    const notes = (song: typeof plain) =>
      song.events.flatMap((event) => (event.kind === "note" ? [event.at] : []));

    expect(notes(swung)[0]).toBe(0);
    expect(notes(swung)[2]).toBeGreaterThan(notes(plain)[2] ?? 0);
  });

  test("every drum style plays something on each beat of a measure, none on off", () => {
    for (const style of ["swing", "bossa", "brushes"] as const) {
      const beats = new Set(patternOf(style, 0, 4).map(([beat]) => Math.floor(beat)));

      expect([...beats].toSorted((a, b) => a - b)).toEqual([0, 1, 2, 3]);
    }
    expect(arrange(song, DEFAULT_BAND).events.some((event) => event.kind === "drum")).toBe(false);

    const drums = arrange(song, { ...DEFAULT_BAND, drums: "swing", swing: 0.67 }).events.filter(
      (event): event is DrumEvent => event.kind === "drum",
    );
    const ride = drums.filter((drum) => drum.piece === "ride").map((drum) => drum.at);

    expect(ride.slice(0, 3)).toEqual([0, 0.5, 0.5 * (1.5 + 0.67 * 0.25)]);
  });

  test("the presets are distinct bands", () => {
    expect(new Set(BAND_PRESETS.map((preset) => JSON.stringify(preset.band))).size).toBe(4);
  });
});
