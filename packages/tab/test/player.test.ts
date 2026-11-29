import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { group, scene } from "svjeez";
import { check, emitSvg } from "svjeez/render";
import { beatAt, measureTab, pointAt, tab, tabTimeline, timeAt } from "../src/index.ts";
import type { TabProps } from "../src/index.ts";
import { playback } from "../src/page.ts";
import type { Frames } from "../src/page.ts";
import { caseOf, fonts } from "./arbitrary.ts";

const face = fonts[0];

if (!face) {
  throw new Error("No fixture fonts loaded.");
}

const propsOf = (score: TabProps["score"], extra: Partial<TabProps> = {}): TabProps => ({
  score,
  font: face,
  width: 600,
  colors: { line: "#8e8e93", ink: "#1d1d1f", muted: "#6e6e73", accent: "#e8751a" },
  ...extra,
});

/** Frames you advance by hand: `advance(ms)` runs one frame that much later. */
const manualFrames = () => {
  let tick: ((now: number) => void) | undefined;
  let now = 0;
  const frames: Frames = (next) => {
    tick = next;
    next(now);

    return () => {
      tick = undefined;
    };
  };

  return {
    frames,
    advance: (ms: number) => {
      now += ms;
      tick?.(now);
    },
    running: () => tick !== undefined,
  };
};

describe("tabTimeline", () => {
  test("times beats at the tempo", () => {
    const timeline = tabTimeline(
      propsOf("q 5/3 7/3 | h 0/1 e r r", { play: { start: 0, bpm: 120 } }),
    );

    expect(timeline.beats.map((b) => b.start)).toEqual([0, 0.5, 1, 2, 2.25]);
    expect(timeline.duration).toBe(2.5);
    expect(timeline.measures.map((m) => [m.start, m.end])).toEqual([
      [0, 1],
      [1, 2.5],
    ]);
    expect(beatAt(timeline, 1.9)?.index).toBe(2);
  });

  test("a point on a beat is that beat's time, and the cursor at that time stands on it", () => {
    fc.assert(
      fc.property(caseOf, ({ score, size, width, tuning, font }) => {
        const timeline = tabTimeline({
          ...propsOf(score, { size, width, tuning, font: fonts[font] ?? face }),
          at: [7, 11],
        });

        for (const beat of timeline.beats) {
          const line = timeline.lines[beat.line];

          if (!line) {
            throw new Error(`beat ${beat.index} has no line`);
          }
          // Beats a moment apart can share an x only when nothing separates them; ask for the first.
          const shared = timeline.beats.find((b) => b.line === beat.line && b.x === beat.x);
          expect(timeAt(timeline, [beat.x, (line.top + line.bottom) / 2])).toBeCloseTo(
            shared?.start ?? beat.start,
            6,
          );
          expect(pointAt(timeline, beat.start)).toEqual({ line: beat.line, x: beat.x });
        }
      }),
      { numRuns: 60 },
    );
  });

  test("dragging right along a line never moves time back", () => {
    const timeline = tabTimeline(
      propsOf("e 5/3 7/3 q 5/2 h 0/1 | 3{ e 1/1 2/1 3/1 } q. 4/4 e 5/5 | w 0/6"),
    );
    const line = timeline.lines[0];

    if (!line) {
      throw new Error("no line");
    }
    let last = -1;

    for (let x = line.left - 20; x <= line.right + 20; x += 0.5) {
      const time = timeAt(timeline, [x, line.top]);
      expect(time).toBeGreaterThanOrEqual(last);
      last = time;
    }
  });
});

describe("play.clock", () => {
  test("puts the cursor on a page-driven clock that checks clean", () => {
    const props = propsOf("q 5/3 7/3 | h 0/1 e r r", {
      at: [10, 10],
      play: { start: 0.5, bpm: 120, clock: "tab" },
    });
    const { size, end = 0 } = measureTab(props);
    const made = scene(
      { size: [620, size[1] + 20], duration: end + 0.5, loop: false, title: "Tab" },
      () => group([tab(props)]),
    );

    expect(emitSvg(made)).toContain("tab");
    expect(check(made).problems.filter(({ severity }) => severity !== "info")).toEqual([]);
  });
});

describe("playback", () => {
  const timeline = tabTimeline(
    propsOf("q 5/3 7/3 5/3 7/3 | q 5/2 7/2 5/2 7/2", {
      play: { start: 0, bpm: 120 },
    }),
  );

  test("plays at its rate and stops at the end", () => {
    const clock = manualFrames();
    const shown: Array<number> = [];
    let ended = 0;
    const tab = playback(timeline, (t) => shown.push(t), {
      frames: clock.frames,
      onEnd: () => ended++,
    });

    tab.play();
    clock.advance(1000);
    expect(tab.state.time).toBeCloseTo(1, 6);
    tab.setRate(0.5);
    clock.advance(1000);
    expect(tab.state.time).toBeCloseTo(1.5, 6);
    clock.advance(10_000);
    expect(tab.state).toMatchObject({ time: 4, playing: false });
    expect(ended).toBe(1);
    expect(clock.running()).toBe(false);
    expect(shown.at(-1)).toBe(4);
  });

  test("loops between its ends", () => {
    const clock = manualFrames();
    const tab = playback(timeline, () => {}, { frames: clock.frames, loop: [1, 2], time: 1 });

    tab.play();
    clock.advance(1250);
    expect(tab.state.time).toBeCloseTo(1.25, 6);
    expect(tab.state.playing).toBe(true);
  });

  test("seeks, steps by beats and reports each new beat", () => {
    const beats: Array<number> = [];
    const tab = playback(timeline, () => {}, {
      frames: manualFrames().frames,
      onBeat: (b) => beats.push(b.index),
    });

    tab.seek(1.2);
    expect(tab.state.beat?.index).toBe(2);
    tab.step(1);
    expect(tab.state.time).toBe(1.5);
    tab.step(-10);
    expect(tab.state.time).toBe(0);
    tab.seek(99);
    expect(tab.state.time).toBe(4);
    expect(beats).toEqual([2, 3, 0, 7]);
  });

  test("orders a loop, and drops one with no length", () => {
    const tab = playback(timeline, () => {}, { frames: manualFrames().frames });

    tab.setLoop([3, 1]);
    expect(tab.state.loop).toEqual([1, 3]);
    tab.setLoop([2, 2]);
    expect(tab.state.loop).toBeUndefined();
  });

  test("listeners hear changes until they leave", () => {
    const tab = playback(timeline, () => {}, { frames: manualFrames().frames });
    const heard: Array<number> = [];
    const leave = tab.subscribe((s) => heard.push(s.time));

    tab.seek(1);
    leave();
    tab.seek(2);
    expect(heard).toEqual([1]);
  });
});
