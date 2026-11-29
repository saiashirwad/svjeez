import { describe, expect, test } from "bun:test";
import { font, group, scene, tokens } from "svjeez";
import { SceneError, check, emitSvg } from "svjeez/render";
import { measureTab, parse, tab } from "../src/index.ts";
import type { TabProps } from "../src/index.ts";
import { fontFixture } from "../../../fixtures/fonts.ts";

const face = font(await Bun.file(fontFixture("JetBrainsMono")).bytes());
const theme = tokens({
  light: {
    line: "#8e8e93",
    ink: "#1d1d1f",
    muted: "#6e6e73",
    accent: "#e8751a",
  },
  dark: {
    line: "#7c7c82",
    ink: "#e5e5ea",
    muted: "#a1a1a6",
    accent: "#ff9f0a",
  },
});

const propsOf = (score: string, extra: Partial<TabProps> = {}): TabProps => ({
  score,
  font: face,
  width: 600,
  colors: { line: theme.line, ink: theme.ink, muted: theme.muted, accent: theme.accent },
  ...extra,
});

describe("parse", () => {
  test("reads note values, dots, chords, rests and barlines", () => {
    const { measures } = parse("q 5/3 e. 0/6+2/5 s r | w 7/1");

    expect(measures).toHaveLength(2);
    expect(measures[0]?.beats).toEqual([
      { duration: 4, dots: 0, notes: [{ string: 3, fret: 5 }] },
      {
        duration: 8,
        dots: 1,
        notes: [
          { string: 6, fret: 0 },
          { string: 5, fret: 2 },
        ],
      },
      { duration: 16, dots: 0, notes: [] },
    ]);
  });

  test("reads techniques and special notes", () => {
    const [measure] = parse("e 5/3h 7/3s 9/3b.5~ x/5 (5)/4 <12>/2 -/3").measures;
    const notes = measure?.beats.map(({ notes }) => notes[0]);

    expect(notes).toEqual([
      { string: 3, fret: 5, to: "slur" },
      { string: 3, fret: 7, to: "slide" },
      { string: 3, fret: 9, bend: 0.5, vibrato: true },
      { string: 5, fret: "x" },
      { string: 4, fret: 5, ghost: true },
      { string: 2, fret: 12, harmonic: true },
      { string: 3, fret: 9, tied: true },
    ]);
  });

  test("tuplets play in the time of the power of two below", () => {
    const [measure] = parse("3{ e 1/1 2/1 3/1 } 5{ s 1/1 2/1 3/1 4/1 5/1 }").measures;

    expect(measure?.beats[0]?.tuplet).toEqual({ count: 3, in: 2 });
    expect(measure?.beats[3]?.tuplet).toEqual({ count: 5, in: 4 });
  });

  test("ignores comments", () => {
    expect(parse("# intro\nq 5/3 # a note").measures[0]?.beats).toHaveLength(1);
  });

  test.each([
    ["q 5/3 zz", "is not a note"],
    ["q -/3", "no note came before it"],
    ["q 5/3k", "is not a technique"],
    ["3{ e 1/1", "never closed"],
    ["e 1/1 }", "closes no tuplet"],
    ["q 5/0", "string 0"],
  ])("rejects %p", (source, message) => {
    expect(() => parse(source)).toThrow(SceneError);
    expect(() => parse(source)).toThrow(message);
  });
});

describe("tab", () => {
  test("wraps measures onto more lines when narrower", () => {
    const score = "q 5/3 7/3 5/3 7/3 | ".repeat(8);
    const [, wide] = measureTab(propsOf(score, { width: 1200 })).size;
    const [, narrow] = measureTab(propsOf(score, { width: 400 })).size;

    expect(narrow).toBeGreaterThan(wide);
  });

  test("style recolors, fades and thickens parts, and turns on the measure highlight", () => {
    const props = propsOf("q 5/3 7/3 | h 0/1 r", {
      play: { start: 0, bpm: 120, clock: "tab" },
      style: {
        strings: { opacity: 0.4, width: 2 },
        frets: { color: "#123456" },
        measure: { opacity: 0.12 },
        cursor: { width: 3 },
      },
    });
    const { size, end = 0 } = measureTab(props);
    const made = scene(
      { size: [620, size[1] + 10], duration: end + 0.5, loop: false, title: "Tab" },
      () => group([tab(props)]),
    );
    const svg = emitSvg(made);

    expect(svg).toContain("#123456");
    expect(svg).toMatch(/stroke-width="2"/);
    expect(check(made).problems.filter(({ severity }) => severity !== "info")).toEqual([]);
  });

  test("rejects a part it does not draw, and an opacity out of range", () => {
    // A config read at runtime can name any part; the library is what rejects it.
    const style = Object.fromEntries([["nope", {}]]);
    expect(() => measureTab(propsOf("q 5/3", { style }))).toThrow('part called "nope"');
    expect(() => measureTab(propsOf("q 5/3", { style: { strings: { opacity: 2 } } }))).toThrow(
      "style.strings.opacity is 2",
    );
  });

  test("rejects a note on a string the tuning lacks", () => {
    expect(() => measureTab(propsOf("q 5/6", { tuning: ["G", "D", "A", "E"] }))).toThrow(
      "is on string 6, but the tuning has 4 strings",
    );
  });

  test("the cursor ends when the last beat does", () => {
    const { end } = measureTab(propsOf("w 0/6 | h 0/6 0/6", { play: { start: 1, bpm: 120 } }));

    expect(end).toBe(1 + 4);
  });

  test("builds a scene that checks clean", () => {
    const props = propsOf(
      "q 0/6+2/5+2/4 e 5/3h 7/3 s 5/2s 7/2 r 3/1 | 3{ e 5/1 8/1 5/1 } q. 7/3b~ e -/3 | w r",
      { at: [20, 20], play: { start: 0.2, bpm: 120 } },
    );
    const { size, end = 0 } = measureTab(props);
    const made = scene(
      { size: [640, size[1] + 40], duration: end + 0.5, title: "Tab", theme },
      () => group([tab(props)]),
    );

    expect(emitSvg(made)).toContain("<svg");
    expect(check(made).problems.filter(({ severity }) => severity !== "info")).toEqual([]);
  });
});
