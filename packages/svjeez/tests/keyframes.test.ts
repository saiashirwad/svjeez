import { expect, expectTypeOf, test } from "bun:test";
import { ease, rect, scene, shape, span, track } from "svjeez";
import type { Track, Vec } from "svjeez";
import { emitSvg, valueAt } from "svjeez/render";
import { laneOf, mixNumber, mixVec } from "../src/model/steps";
import type { Timing } from "../src/model/steps";
import { passageOf } from "../src/author/track";

const timing: Timing = { duration: 4, clock: { offset: 0, end: 4, clips: [] }, reads: new Map() };

const sample = (value: Track<number>, t: number): number =>
  valueAt(laneOf(passageOf(value).data, 0, timing, mixNumber, "test"), t, mixNumber);

test("values at the frame times, held before the first and after the last", () => {
  const bounce = track([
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
  track([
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
  const wave = track([
    [0, 0],
    [1, 10, ease.linear],
    [2, 0, ease.linear],
  ]).loop(2, { phase: 1 });

  expect(sample(wave, 0)).toBeCloseTo(10, 3);
  expect(sample(wave, 1)).toBeCloseTo(0, 3);

  const there = track([
    [0, [0, 0]],
    [1, [10, 20], ease.linear],
  ]);

  expect(
    valueAt(laneOf(passageOf(there).data, [0, 0], timing, mixVec, "test"), 0.5, mixVec),
  ).toEqual([5, 10]);
});

test("frames out of order, or none, are an error", () => {
  expect(() =>
    track([
      [1, 0],
      [0.5, 1],
    ]),
  ).toThrow("do not decrease");
  expect(() => track([] as ReadonlyArray<[number, number]>)).toThrow("at least one keyframe");
});

test("a single keyframe validates its time just like a multi-frame track", () => {
  for (const time of [-1, Number.NaN, Infinity, -Infinity]) {
    expect(() => track([[time, 10]])).toThrow("track()");
  }

  expect(sample(track([[0, 10]]), 0)).toBe(10);
  expect(sample(track([[2, 10]]), 3)).toBe(10);
});

const render = (opacity: Track<number>, offset: Track<Vec>) =>
  emitSvg(
    scene({ title: "keys", size: [100, 100], duration: 4 }, () =>
      shape({
        geometry: rect(10, 10),
        fill: "#000000",
        at: [0, 0],
        opacity,
        motion: { offset },
      }),
    ),
  );

test("a list emits the same SVG as the chain it stands for, points and colours too", () => {
  const listed = render(
    track([
      [0, 0],
      [1.2, 1, ease.out],
      [3, 0],
    ]),
    track([
      [0.5, [0, 0]],
      [2, [30, -10], ease.inOut],
    ]),
  );
  const chained = render(
    track(0).to(1, span(0, 1.2), { curve: ease.out }).to(0, span(1.2, 1.8)),
    track([0, 0]).to([30, -10], span(0.5, 1.5), { curve: ease.inOut }),
  );

  expect(listed).toBe(chained);
  expect(
    passageOf(
      track([
        [0, "#f00"],
        [2, "#00f"],
      ]),
    ),
  ).toEqual(passageOf(track("#f00").to("#00f", span(0, 2))));
});

test("a list infers the track the chained form gives", () => {
  expectTypeOf(track([[0, 0]])).toEqualTypeOf<Track<number>>();
  expectTypeOf(track([[0, 0]])).toEqualTypeOf(track(0));
  expectTypeOf(
    track([
      [0, [0, 0]],
      [1, [290, -25], ease.inOut],
    ]),
  ).toEqualTypeOf<Track<Vec>>();
  expectTypeOf(track([[0, [0, 0]]])).toEqualTypeOf(track([0, 0]));
  expectTypeOf(
    track([
      [0, "#f00"],
      [2, "#00f"],
    ]),
  ).toEqualTypeOf<Track<string>>();

  const start = 0.5;
  const end = start + 1;
  expectTypeOf(
    track([
      [start, [0, 0]],
      [end, [290, -25], ease.inOut],
    ]),
  ).toEqualTypeOf<Track<Vec>>();

  // @ts-expect-error: one list holds one kind of value, so a mixed one is no track.
  const mixed: Track<number> = track([
    [0, 0],
    [1, [10, 20]],
  ]);
  void mixed;
});

test("a list refuses times that are not finite or that go backwards", () => {
  expect(() =>
    track([
      [0, 0],
      [Number.NaN, 1],
    ]),
  ).toThrow("finite");
  expect(() =>
    track([
      [0, 0],
      [Infinity, 1],
    ]),
  ).toThrow("finite");
  expect(() =>
    track([
      [2, 0],
      [1, 1],
    ]),
  ).toThrow("Sort the frames by time");
});

test("two frames at one time are a cut", () => {
  const cut = track([
    [0, 0],
    [1, 10, ease.linear],
    [1, 0],
    [2, 5, ease.linear],
  ]);

  expect(sample(cut, 0.5)).toBeCloseTo(5, 6);
  expect(sample(cut, 0.999)).toBeCloseTo(10, 1);
  expect(sample(cut, 1.001)).toBeCloseTo(0, 1);
  expect(sample(cut, 1.5)).toBeCloseTo(2.5, 2);
});
