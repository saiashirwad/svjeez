import { expect, test } from "bun:test";
import { parsePath } from "../src/path.ts";

test("incomplete MathJax coordinates fail before producing an invalid ring", () => {
  expect(() => parsePath("M0 0L1", '"x"')).toThrow("incomplete coordinates");
  expect(() => parsePath("M0 0C1 2 3 4 5", '"x"')).toThrow("incomplete coordinates");
  expect(parsePath("M0 0L1 2H3V4", '"x"')[0]?.segments.map(({ to }) => to)).toEqual([
    [1, 2],
    [3, 2],
    [3, 4],
  ]);
});
