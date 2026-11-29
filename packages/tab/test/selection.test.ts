import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import {
  areasOf,
  beatNear,
  format,
  parse,
  rangeOf,
  select,
  spanOf,
  tabTimeline,
} from "../src/index.ts";
import type { Score, TabProps } from "../src/index.ts";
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

/** A score as parse() would give it: tied notes take the fret before them on their string. */
const settled = (score: Score) => parse(format(score));

describe("format", () => {
  test("writes text that parses back to the same score", () => {
    fc.assert(
      fc.property(caseOf, ({ score }) => {
        const once = settled(score);

        expect(parse(format(once))).toEqual(once);
      }),
      { numRuns: 150 },
    );
  });

  test("writes each technique in the form parse() reads", () => {
    const text = "q 5/3^ 7/3 e (5)/2 <12>/1+x/6 s 7/3sb.5~ 9/3 | 3{ e 1/1 2/1 3/1 } h. -/1b |";

    expect(format(parse(text))).toBe(
      ["q 5/3^ 7/3 e (5)/2 <12>/1+x/6 s 7/3sb0.5~ 9/3 |", "3{ e 1/1 2/1 3/1 } h. -/1b |"].join(
        "\n",
      ),
    );
  });
});

describe("select", () => {
  test("keeps the beats of the range in their measures", () => {
    const score = parse("q 1/1 2/1 3/1 4/1 | q 5/1 6/1 7/1 8/1 | w 9/1");

    expect(format(select(score, { from: 2, to: 5 }))).toBe("q 3/1 4/1 |\nq 5/1 6/1 |");
    expect(select(score, { from: 20, to: 30 }).measures).toEqual([]);
  });

  test("a selection starting on a tied note still reads back", () => {
    const score = parse("h 5/3 h -/3 | q -/3 7/3");

    expect(format(select(score, { from: 1, to: 2 }))).toBe("h 5/3 |\nq -/3 |");
    expect(() => parse(format(select(score, { from: 1, to: 2 })))).not.toThrow();
  });
});

describe("selection geometry", () => {
  const timeline = tabTimeline(
    propsOf("q 1/1 2/1 3/1 4/1 | ".repeat(12), { width: 420, play: { start: 0, bpm: 120 } }),
  );

  test("the beat near a beat's own spot is that beat", () => {
    for (const beat of timeline.beats) {
      const line = timeline.lines[beat.line];

      expect(line && beatNear(timeline, [beat.x, (line.top + line.bottom) / 2])?.index).toBe(
        beat.index,
      );
    }
  });

  test("a range spans its beats in time and covers one area a line, inside each line", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: timeline.beats.length - 1 }),
        fc.integer({ min: 0, max: timeline.beats.length - 1 }),
        (a, b) => {
          const range = rangeOf(a, b);
          const first = timeline.beats[range.from];
          const last = timeline.beats[range.to];
          const areas = areasOf(timeline, range, 8);

          expect(spanOf(timeline, range)).toEqual([first?.start ?? -1, last?.end ?? -1]);
          expect(areas.map((area) => area.line)).toEqual(
            Array.from(
              { length: (last?.line ?? 0) - (first?.line ?? 0) + 1 },
              (_, i) => (first?.line ?? 0) + i,
            ),
          );
          for (const area of areas) {
            const line = timeline.lines[area.line];

            expect(area.left).toBeGreaterThanOrEqual((line?.left ?? 0) - 0.5);
            expect(area.right).toBeLessThanOrEqual((line?.right ?? 0) + 0.5);
            expect(area.right).toBeGreaterThan(area.left);
            expect([area.top, area.bottom]).toEqual([
              (line?.top ?? 0) - 8,
              (line?.bottom ?? 0) + 8,
            ]);
          }
        },
      ),
    );
  });
});
