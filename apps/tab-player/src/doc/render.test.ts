import { describe, expect, test } from "bun:test";
import type { TabProps } from "@svjeez/tab";
import { font } from "svjeez";
import { fontFixture } from "../../../../fixtures/fonts.ts";
import { drawnRows, MARGIN, rowsOf } from "./render.ts";

const face = font(await Bun.file(fontFixture("JetBrainsMono")).bytes());
const BAR = "e 5/3 7/3 5/2 7/2 q 5/1 7/1";
const propsOf = (score: string): TabProps => ({
  score,
  font: face,
  width: 600 - 2 * MARGIN,
  colors: { line: "#8e8e93", ink: "#1d1d1f", muted: "#6e6e73", accent: "#e8751a" },
});

describe("rowsOf", () => {
  test("rows stack from the top of the drawing to its bottom", () => {
    const { rows, height } = rowsOf(
      propsOf(Array.from({ length: 12 }, () => BAR).join(" | ")),
      600,
    );

    expect(rows.length).toBeGreaterThan(2);
    expect(rows[0]?.top).toBe(0);
    rows.forEach((row, i) => expect(row.top + row.height).toBe(rows[i + 1]?.top ?? height));
  });

  test("after an edit, only the rows it changed are drawn again", () => {
    drawnRows.clear();
    const measures = Array.from({ length: 12 }, () => BAR);
    const before = rowsOf(propsOf(measures.join(" | ")), 600);
    const svgs = before.rows.map((row) => row.svg());
    const after = rowsOf(
      propsOf(measures.map((m, i) => (i === 0 ? m.replace("5/3", "6/3") : m)).join(" | ")),
      600,
    );

    expect(drawnRows.size).toBe(before.rows.length);
    expect(after.rows.slice(1).map((row) => row.svg())).toEqual(svgs.slice(1));
    expect(drawnRows.size).toBe(before.rows.length);
    expect(after.rows[0]?.svg()).not.toBe(svgs[0]);
    expect(drawnRows.size).toBe(before.rows.length + 1);
  });
});
