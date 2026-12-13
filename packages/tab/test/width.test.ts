import { describe, expect, test } from "bun:test";
import { SceneError } from "svjeez/render";
import { format, parse, replaceBeats, replaceText, select } from "../src/index.ts";
import { layoutOf } from "../src/layout.ts";

const layout = (source: string, width = 2000) =>
  layoutOf(parse(source), {
    size: 12,
    width,
    strings: 6,
    gutter: 20,
    extentOf: () => ({ left: 6, right: 6 }),
  });

const widthsOf = (source: string, width?: number) =>
  layout(source, width).systems.flatMap((s) => s.measures.map((m) => m.right - m.left));

describe("measure width hint", () => {
  test("reads @width: anywhere in a measure and writes it first", () => {
    const score = parse("q 5/3 @width:1.5 7/3 | q 0/1 |");

    expect(score.measures.map((m) => m.width)).toEqual([1.5, undefined]);
    expect(format(score)).toBe("@width:1.5 q 5/3 7/3 |\nq 0/1 |");
    expect(parse(format(score))).toEqual(score);
  });

  test("a hinted measure is laid out wider, and the others are not", () => {
    // Two measures on a roomy line: neither stretches, so each is as wide as it is laid out.
    const [plain = 0, other = 0] = widthsOf("q 5/3 7/3 | q 5/3 7/3 |");
    const [hinted = 0, same = 0] = widthsOf("@width:1.5 q 5/3 7/3 | q 5/3 7/3 |");

    expect(hinted).toBeGreaterThan(plain);
    expect(Math.abs(hinted - 1.5 * plain)).toBeLessThanOrEqual(2);
    expect(same).toBe(other);
  });

  test("a width of 1 changes nothing", () => {
    expect(widthsOf("@width:1 q 5/3 7/3 | q 1/1 |")).toEqual(widthsOf("q 5/3 7/3 | q 1/1 |"));
  });

  test("a measure that no longer fits moves to the next line", () => {
    const rows = layout("q 5/3 7/3 | @width:6 q 5/3 7/3 |", 300).systems;

    expect(rows.map((s) => s.measures.length)).toEqual([1, 1]);
  });

  test.each([
    ["q 1/1 @width:0.5 |", "is not a width"],
    ["q 1/1 @width:0 |", "is not a width"],
    ["q 1/1 @width:-2 |", "is not a width"],
    ["q 1/1 @width:wide |", "is not a width"],
    ["q 1/1 @width: |", "is not a width"],
    ["q 1/1 @width:Infinity |", "is not a width"],
    ["q 1/1 | @width:2 |", "has no beats"],
  ])("%s is an error", (source, message) => {
    expect(() => parse(source)).toThrow(SceneError);
    expect(() => parse(source)).toThrow(message);
  });

  test("editing a measure's beats keeps its width", () => {
    const score = parse("@width:2 q 1/1 2/1 | q 3/1 |");
    const beats = parse("q 5/1 6/1 7/1").measures[0]?.beats ?? [];

    expect(replaceBeats(score, { from: 0, to: 1 }, beats).score.measures[0]?.width).toBe(2);
    expect(replaceText(score, { from: 0, to: 1 }, "q 4/1").score.measures[0]?.width).toBe(2);
    expect(replaceText(score, { from: 0, to: 1 }, "@width:3 q 4/1").score.measures[0]?.width).toBe(
      3,
    );
  });

  test("a selection shows the width of the measures it takes", () => {
    const score = parse("@width:2 q 1/1 2/1 | q 3/1 | @width:1.5 q 4/1 |");

    expect(format(select(score, { from: 1, to: 3 }))).toBe(
      "@width:2 q 2/1 |\nq 3/1 |\n@width:1.5 q 4/1 |",
    );
  });
});
