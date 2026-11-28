import { expect, test } from "bun:test";
import { ease, span, track } from "svjeez";
import type { Track, Vec } from "svjeez";
import { valueAt } from "svjeez/render";
import { laneOf, mixNumber, mixVec } from "../src/model/steps";
import type { Timing } from "../src/model/steps";
import { passageOf } from "../src/author/track";

const timing: Timing = { duration: 4, clock: { offset: 0, end: 4, clips: [] }, reads: new Map() };

const sample = (value: Track<number>, t: number): number =>
  valueAt(laneOf(passageOf(value).data, 0, timing, mixNumber, "test"), t, mixNumber);

test("values at the frame times, held before the first and after the last", () => {
  const bounce = track.keyframes([
    [0.5, 0],
    [1, 100, ease.linear],
    [2, 0, ease.linear],
    [3, 40, ease.linear],
  ]);

  expect(sample(bounce, 0)).toBe(0);
  expect(sample(bounce, 0.5)).toBeCloseTo(0, 6);
  expect(sample(bounce, 1)).toBeCloseTo(100, 6);
  expect(sample(bounce, 1.5)).toBeCloseTo(50, 6);
  expect(sample(bounce, 2)).toBeCloseTo(0, 6);
  expect(sample(bounce, 2.5)).toBeCloseTo(20, 6);
  expect(sample(bounce, 3.5)).toBeCloseTo(40, 6);
});

const madeItIsTheChainOfToCallsItStands = () =>
  track.keyframes([
    [0, 0],
    [1, 10, ease.out],
    [3, 0, ease.in],
  ]);

test("it is the chain of to() calls it stands for, and the same every time", () => {
  const written = track(0)
    .to(10, span(0, 1), { curve: ease.out })
    .to(0, span(1, 2), { curve: ease.in });

  expect(passageOf(madeItIsTheChainOfToCallsItStands())).toEqual(passageOf(written));
  expect(passageOf(madeItIsTheChainOfToCallsItStands())).toEqual(
    passageOf(madeItIsTheChainOfToCallsItStands()),
  );
});

test("it is a track: it loops, and it takes points", () => {
  const wave = track
    .keyframes([
      [0, 0],
      [1, 10, ease.linear],
      [2, 0, ease.linear],
    ])
    .loop(2, { phase: 1 });

  expect(sample(wave, 0)).toBeCloseTo(10, 3);
  expect(sample(wave, 1)).toBeCloseTo(0, 3);

  const there = track.keyframes<Vec>([
    [0, [0, 0]],
    [1, [10, 20], ease.linear],
  ]);

  expect(
    valueAt(laneOf(passageOf(there).data, [0, 0], timing, mixVec, "test"), 0.5, mixVec),
  ).toEqual([5, 10]);
});

test("frames out of order, or none, are an error", () => {
  expect(() =>
    track.keyframes([
      [1, 0],
      [0.5, 1],
    ]),
  ).toThrow("increasing order");
  expect(() =>
    track.keyframes([
      [1, 0],
      [1, 1],
    ]),
  ).toThrow("increasing order");
  expect(() => track.keyframes<number>([])).toThrow("at least one frame");
});

test("a single keyframe validates its time just like a multi-frame track", () => {
  for (const time of [-1, Number.NaN, Infinity, -Infinity]) {
    expect(() => track.keyframes([[time, 10]])).toThrow("track.keyframes()");
  }

  expect(sample(track.keyframes([[0, 10]]), 0)).toBe(10);
  expect(sample(track.keyframes([[2, 10]]), 3)).toBe(10);
});
