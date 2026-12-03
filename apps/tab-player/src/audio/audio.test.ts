import { describe, expect, test } from "bun:test";
import { classOf, parse, tabTimeline } from "@svjeez/tab";
import { font } from "svjeez";
import { fontFixture } from "../../../../fixtures/fonts.ts";
import { scheduler } from "./scheduler.ts";
import type { Sink, Timing } from "./scheduler.ts";
import { audible, presetOf, withPreset, withSource } from "./settings.ts";
import { DEFAULT_SOUND } from "../../model/sound.ts";
import { eventsIn, padAt, songOf } from "./song.ts";
import type { SoundEvent } from "./song.ts";
import { nearestVoicing, voiceLeading, voicings } from "./voicing.ts";

const face = font(await Bun.file(fontFixture("JetBrainsMono")).bytes());
const STANDARD = ["E", "B", "G", "D", "A", "E"];
const SCORE = "@Am7 q 5/6 5/5 8/4 5/3 | @Dm7 q 5/5+3/4 x/3 <12>/2 (3)/1 | @- q 0/1 -/1";

const timelineOf = (score: string, tuning = STANDARD) =>
  tabTimeline({
    score,
    font: face,
    width: 800,
    colors: { line: "#8e8e93", ink: "#1d1d1f", muted: "#6e6e73", accent: "#e8751a" },
    tuning,
    play: { start: 0, bpm: 100 },
  });

const songOfText = (text: string) => songOf(timelineOf(text), parse(text), STANDARD);

describe("voicing", () => {
  test("a voicing is close, around the middle of the keyboard, and spells the chord", () => {
    for (const voicing of voicings([0, 4, 7, 11])) {
      expect(voicing.length).toBe(4);
      expect(Math.max(...voicing) - Math.min(...voicing)).toBeLessThan(12);
      expect(Math.min(...voicing)).toBeGreaterThanOrEqual(55);
      expect(Math.max(...voicing)).toBeLessThanOrEqual(78);
      expect(new Set(voicing.map(classOf))).toEqual(new Set([0, 4, 7, 11]));
    }
  });

  test("the next chord takes the inversion that moves least", () => {
    const c = nearestVoicing([0, 4, 7], undefined);
    const am = nearestVoicing([9, 0, 4], c);

    expect(voiceLeading(c, am)).toBeLessThanOrEqual(4);
    expect(
      voicings([9, 0, 4]).every((other) => voiceLeading(c, am) <= voiceLeading(c, other)),
    ).toBe(true);
  });

  test("a ii V I stays in range without creeping", () => {
    let voicing = nearestVoicing([2, 5, 9, 0], undefined);

    for (const chord of [
      [7, 11, 2, 5],
      [0, 4, 7, 11],
      [9, 0, 4, 7],
    ]) {
      const next = nearestVoicing(chord, voicing);
      expect(voiceLeading(voicing, next)).toBeLessThanOrEqual(8);
      expect(Math.min(...next)).toBeGreaterThanOrEqual(55);
      voicing = next;
    }
  });
});

describe("song", () => {
  const song = songOfText(SCORE);

  test("notes sound at the pitch of their string and fret", () => {
    const notes = song?.events.filter((event) => event.kind === "note") ?? [];

    expect(notes[0]).toMatchObject({ at: 0, pitch: 40 + 5, dead: false });
    expect(notes.some((note) => note.kind === "note" && note.dead)).toBe(true);
    expect(
      notes.some((note) => note.kind === "note" && note.harmonic && note.pitch === 59 + 12),
    ).toBe(true);
  });

  test("ghost notes are quieter and a tie is not struck again", () => {
    const notes = song?.events.flatMap((event) => (event.kind === "note" ? [event] : [])) ?? [];
    const ghost = notes.find((note) => note.pitch === 64 + 3);
    const open = notes.filter((note) => note.pitch === 64);

    expect(ghost?.level).toBeLessThan(notes[0]?.level ?? 0);
    expect(open).toHaveLength(1);
    expect(open[0]?.length).toBeGreaterThanOrEqual(1.2);
  });

  test("the chord in effect has a pad and a bass, none after @-", () => {
    const pads = song?.pads ?? [];
    const bass = song?.events.filter((event) => event.kind === "bass") ?? [];

    expect(pads.map((pad) => pad.at)).toEqual([0, 2.4]);
    expect(pads[0]?.length).toBeCloseTo(2.4);
    expect(bass.map((event) => event.at)).toEqual([0, 2.4]);
    expect(bass[0]).toMatchObject({ pitch: 36 + 9 });
    expect(song && padAt(song, 5)).toBeUndefined();
    expect(song && padAt(song, 1)?.length).toBeCloseTo(1.4);
  });

  test("a click on every quarter, accented on the downbeat", () => {
    const clicks = song?.events.filter((event) => event.kind === "click") ?? [];

    expect(clicks.slice(0, 5).map((event) => event.kind === "click" && event.accent)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
    expect(clicks[1]?.at).toBeCloseTo(0.6);
  });

  test("events in a window are those that start in it", () => {
    const heard = song ? eventsIn(song, 0.5, 1.3).map((event) => event.at) : [];

    expect(heard.length).toBeGreaterThan(0);
    expect(heard.every((at) => at >= 0.5 && at < 1.3)).toBe(true);
  });

  test("a score that isn't the timeline's beats makes no song", () => {
    expect(songOf(timelineOf("q 1/1"), parse("q 1/1 2/1"), STANDARD)).toBeUndefined();
  });
});

describe("scheduler", () => {
  const song = {
    duration: 4,
    pads: [],
    chords: [],
    grid: { quarter: 0.5, measures: [{ start: 0, end: 4 }] },
    events: [0, 0.5, 1, 1.5, 2, 3].map((at): SoundEvent => ({ kind: "click", at, accent: false })),
  };

  const rig = () => {
    let clock = 0;
    const played: Array<{ at: number; when: number; scale: number }> = [];
    const log: Array<string> = [];
    const sink: Sink = {
      play: (event, when, scale) => played.push({ at: event.at, when, scale }),
      silence: () => log.push("silence"),
      unschedule: () => log.push("unschedule"),
    };
    const plan = scheduler(sink, () => clock);
    plan.load(song);
    const run = (until: number, timing: (now: number) => Timing | undefined) => {
      for (; clock < until; clock += 0.025) {
        const next = timing(clock);

        if (next) {
          plan.sync(next);
        }
        plan.tick();
      }
    };

    return { played, log, plan, run, now: () => clock };
  };

  test("events land on the audio clock where the player's time puts them", () => {
    const { played, run } = rig();
    run(1.2, (now) => ({ time: now, playing: true, rate: 1, loop: null }));

    expect(played.map((p) => p.at)).toEqual([0, 0.5, 1]);

    for (const p of played) {
      expect(p.when).toBeCloseTo(p.at, 1);
    }
  });

  test("a faster tempo brings events sooner on the audio clock", () => {
    const { played, run } = rig();
    run(0.7, (now) => ({ time: now * 2, playing: true, rate: 2, loop: null }));

    expect(played.map((p) => p.at)).toEqual([0, 0.5, 1, 1.5]);
    expect(played[1]?.when).toBeCloseTo(0.25, 1);
    expect(played[1]?.scale).toBe(0.5);
  });

  test("a loop wraps without a second look at the events or a silence", () => {
    const { played, log, run } = rig();
    run(2.1, (now) => ({ time: 1 + (now % 1), playing: true, rate: 1, loop: [1, 2] }));

    expect(played.map((p) => p.at)).toEqual([1, 1.5, 1, 1.5, 1]);
    expect(log).toEqual(["silence"]);
  });

  test("a seek drops what was scheduled and starts again from there", () => {
    const { played, log, plan, run, now } = rig();
    run(0.5, (t) => ({ time: t, playing: true, rate: 1, loop: null }));
    plan.sync({ time: 2, playing: true, rate: 1, loop: null });
    run(now() + 0.2, (t) => ({
      time: 2 + (t - now()) + 0.025,
      playing: true,
      rate: 1,
      loop: null,
    }));

    expect(log.filter((entry) => entry === "silence").length).toBeGreaterThanOrEqual(2);
    expect(played.some((p) => p.at === 2)).toBe(true);
  });

  test("pausing silences and schedules nothing more", () => {
    const { played, log, plan, run } = rig();
    run(0.3, (t) => ({ time: t, playing: true, rate: 1, loop: null }));
    plan.sync({ time: 0.3, playing: false, rate: 1, loop: null });
    const before = played.length;
    run(3, () => undefined);

    expect(log.at(-1)).toBe("silence");
    expect(played.length).toBe(before);
  });
});

describe("settings", () => {
  test("presets set the sources, the default is the tab alone", () => {
    expect(presetOf(DEFAULT_SOUND)?.id).toBe("tab");
    expect(presetOf(withPreset(DEFAULT_SOUND, "backing"))?.id).toBe("backing");
    expect(withPreset(DEFAULT_SOUND, "backing")).toMatchObject({
      tab: { on: false },
      backing: { on: true },
      click: { on: true },
    });
    expect(presetOf(withSource(DEFAULT_SOUND, "click", { on: true }))).toBeUndefined();
  });

  test("nothing is heard when muted or every source is off or silent", () => {
    expect(audible(DEFAULT_SOUND)).toBe(true);
    expect(audible({ ...DEFAULT_SOUND, muted: true })).toBe(false);
    expect(audible(withSource(DEFAULT_SOUND, "tab", { on: false }))).toBe(false);
    expect(audible(withSource(DEFAULT_SOUND, "tab", { volume: 0 }))).toBe(false);
  });
});
