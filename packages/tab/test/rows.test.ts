import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { group, scene } from "svjeez";
import { boxesOf } from "svjeez/render";
import { labels, measureTab, parse, tab, tabRows } from "../src/index.ts";
import type { TabProps } from "../src/index.ts";

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
import { caseOf, decorOf, fonts } from "./arbitrary.ts";
import { problemsOf, textOf } from "./inspect.ts";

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

const BAR = "@Am e 5/3 7/3 5/2 7/2 q 5/1 7/1";
// Twelve measures in a few rows at 600 pixels; measure 6 has the digits measure 5 would get from a transpose.
const SCORE = Array.from({ length: 12 }, () => BAR).join(" | ");

/** Each mark's box by its own key, from the whole tab or from every row drawn in its band and put back in place. */
const boxes = (props: TabProps, rows: boolean) => {
  const [width, height] = measureTab(props).size;
  const marks = rows
    ? tabRows(props).rows.flatMap((row) =>
        Object.entries(
          boxesOf(
            scene({ size: [width, row.height], title: "Row", duration: 1 }, () =>
              group({ offset: [0, -row.top] }, [row.draw()]),
            ),
          ),
        ).map(([path, box]) => [path, { ...box, y: box.y + row.top }] as const),
      )
    : Object.entries(
        boxesOf(
          scene({ size: [width, height], title: "Tab", duration: 1 }, () => group([tab(props)])),
        ),
      );

  return Object.fromEntries(
    marks.flatMap(([path, box]) => {
      const own = path.split("/").at(-1) ?? "";

      return /^(line|notes|beat)\./.test(own) || !own.includes(".") ? [] : [[own, box]];
    }),
  );
};

/** The same marks in the same places, to float dust: moving a row into its band and back isn't exact. */
const expectSame = (rows: Record<string, Box>, whole: Record<string, Box>) => {
  expect(Object.keys(rows).sort()).toEqual(Object.keys(whole).sort());

  for (const [key, box] of Object.entries(whole)) {
    const other = rows[key];
    const off = other
      ? Math.max(
          Math.abs(other.x - box.x),
          Math.abs(other.y - box.y),
          Math.abs(other.width - box.width),
          Math.abs(other.height - box.height),
        )
      : Infinity;

    expect({ key, off: off < 1e-6 }).toEqual({ key, off: true });
  }
};

const keys = (extra: Partial<TabProps> = {}) =>
  tabRows(propsOf(SCORE, extra)).rows.map((r) => r.key);

/** Twelve measures under one chord, named in measure 1 and carried through the whole tab. */
const one = (chord: string) =>
  `@${chord} ${Array.from({ length: 12 }, () => "e 5/3 7/3 5/2 7/2 q 5/1 7/1").join(" | ")}`;

const connectors = (marks: Record<string, Box>) =>
  Object.keys(marks)
    .filter((key) => /^(tie|slur)\./.test(key))
    .sort();

describe("tabRows", () => {
  test("rows cover every measure once, in order, in bands that meet", () => {
    const props = propsOf(SCORE, { at: [10, 20] });
    const { rows, size } = tabRows(props);
    const measures = rows.flatMap(({ measures: [first, last] }) =>
      Array.from({ length: last - first + 1 }, (_, i) => first + i),
    );

    expect(rows.length).toBeGreaterThan(2);
    expect(measures).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(rows[0]?.top).toBe(20);
    rows.forEach((row, i) => {
      expect(row.index).toBe(i);
      expect(row.top + row.height).toBe(rows[i + 1]?.top ?? 20 + size[1]);
    });
    expect(size).toEqual(measureTab(props).size);
  });

  test("an edit changes the key of its row only", () => {
    const before = tabRows(propsOf(SCORE)).rows;
    const measures = SCORE.split(" | ");
    const edited = measures.map((m, i) => (i === 5 ? m.replace("5/3", "6/3") : m)).join(" | ");
    const after = tabRows(propsOf(edited)).rows;
    const row = before.findIndex(({ measures: [first, last] }) => first <= 5 && 5 <= last);

    expect(after.map((r) => r.measures)).toEqual(before.map((r) => r.measures));
    expect(after.map((r, i) => r.key === before[i]?.key)).toEqual(before.map((_, i) => i !== row));
  });

  test("keys stay when nothing changes, and change with the look", () => {
    expect(keys()).toEqual(keys());
    expect(keys({ style: { strings: { opacity: 0.5 } } }).some((k, i) => k === keys()[i])).toBe(
      false,
    );
    expect(keys({ size: 13 }).some((k, i) => k === keys()[i])).toBe(false);
  });

  test("a chord carried into later rows changes the rows whose notes it colors", () => {
    const notes = labels("degree");
    const plain = [tabRows(propsOf(one("Am"))).rows, tabRows(propsOf(one("C"))).rows];
    const colored = [
      tabRows(propsOf(one("Am"), { notes })).rows,
      tabRows(propsOf(one("C"), { notes })).rows,
    ];

    // Without a highlighter only the row showing the name draws it; with one, every row's colors follow the harmony.
    expect(plain[0]?.map((r, i) => r.key === plain[1]?.[i]?.key)).toEqual(
      plain[0]?.map((_, i) => i !== 0),
    );
    expect(colored[0]?.every((r, i) => r.key !== colored[1]?.[i]?.key)).toBe(true);
  });

  test("ties and slurs across a row break draw as in the whole tab", () => {
    // A tie and a slur from the last beat of every measure into the next one, wherever the lines break.
    const score = Array.from({ length: 12 }, () => "e 5/3 7/3 5/2 7/2 q 5/1 7/1h")
      .join(" | ")
      .replaceAll("| e 5/3", "| e -/1+5/3");
    const props = propsOf(score);
    const whole = boxes(props, false);
    const rows = boxes(props, true);

    expect(connectors(whole).length).toBeGreaterThan(10);
    expect(connectors(rows)).toEqual(connectors(whole));
    expectSame(rows, whole);
  });

  test("random tabs draw row by row as they do whole, and every row passes inspection", () => {
    fc.assert(
      fc.property(caseOf, (c) => {
        const font = fonts[c.font] ?? face;
        const props: TabProps = {
          score: c.score,
          font,
          size: c.size,
          width: c.width,
          tuning: c.tuning,
          colors: { line: "#8e8e93", ink: "#1d1d1f", muted: "#6e6e73", accent: "#e8751a" },
          notes: decorOf(c.decor),
        };
        const problems = tabRows(props).rows.flatMap((row) =>
          problemsOf(props, font, row).map((problem) => `row ${row.index}: ${problem}`),
        );

        if (problems.length > 0) {
          throw new Error(`${problems.slice(0, 5).join("\n")}\n\n${textOf(c.score)}`);
        }
        expectSame(boxes(props, true), boxes(props, false));
      }),
      { numRuns: 100 },
    );
  });

  test("rows carry no clock, and name their fret numbers for a page to light", () => {
    const rows = tabRows(propsOf(parse(SCORE), { play: { start: 0, bpm: 100, clock: "tab" } }));
    const keys = Object.keys(
      boxesOf(
        scene({ size: [600, 400], title: "Row", duration: 1 }, () => group([rows.rows[0]!.draw()])),
      ),
    ).map((path) => path.split("/").at(-1) ?? "");

    expect(keys.some((key) => key.startsWith("cursor") || key.startsWith("measure."))).toBe(false);
    expect(rows.marks.cursor?.fill).toBe("#e8751a");
    expect(rows.marks.playing?.fill).toBe("#e8751a");
    expect(rows.marks.measure).toBeUndefined();
  });
});
