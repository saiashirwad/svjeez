import { expect, test } from "bun:test";
import { font, track } from "svjeez";
import { Route, pie } from "../src/index.ts";
import { fontFixture } from "../../../fixtures/fonts.ts";

const mono = await font.load(fontFixture("JetBrainsMono"));

test("edge timelines are rejected by diagrams that do not draw edges", () => {
  expect(() =>
    // @ts-expect-error pie charts have reveal, not edge timelines
    pie({ a: 1 }, { font: mono, draw: { a: track(0) } }),
  ).toThrow("does not support edge draw");
});

test("routes reject empty hops and non-finite progress", () => {
  expect(() => new Route([])).toThrow("at least one hop");
  expect(() => new Route([[]])).toThrow("at least one point");

  const route = new Route([
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
  ]);

  for (const progress of [Number.NaN, Infinity, -Infinity]) {
    expect(() => route.at(progress)).toThrow("finite progress");
  }
  expect(route.at(-1)).toEqual([0, 0]);
  expect(route.at(2)).toEqual([10, 0]);
});
