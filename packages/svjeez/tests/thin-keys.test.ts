import { expect, test } from "bun:test";
import { font, rect, scene, shape, span, text, track, typed } from "svjeez";
import { emitSvg } from "svjeez/render";
import { thinKeys } from "../src/svg/keys";
import type { Key } from "../src/svg/keys";
import { ease } from "../src/model/time";
import type { Ease } from "../src/model/time";
import { interpret } from "./css-interpreter";
import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("JetBrainsMono"));

const keysOf = (rows: ReadonlyArray<readonly [t: number, x: number, curve?: Ease]>): Array<Key> =>
  rows.map(([t, x, curve = ease.linear]) => ({ t, values: { x }, ease: curve }));

/** How many stops each @keyframes has, by the property its first stop sets. */
const stopsOf = (svg: string): Record<string, number> =>
  Object.fromEntries(
    [...interpret(svg).keyframes.values()].map((frames) => [
      Object.keys(frames[0]?.declarations ?? {}).join(),
      frames.length,
    ]),
  );

test("typing a line of 34 characters is a steps(n) segment, not a stop a keystroke", () => {
  const model = scene({ size: [800, 450], duration: 24, title: "Typed" }, () =>
    text(
      { font: mono, size: 16, fill: "#000000", at: [142, 180], anchor: "baseline-left" },
      typed(track("").to("curl https://shop.example/api/cart", span(0.6, 2)), {
        caret: { opacity: track(0).set(1, span(0.3, 0.01)).set(0, span(3.3, 0.01)) },
      }),
    ),
  );
  const svg = emitSvg(model);

  // Each keystroke used to be its own stop: 36 in the clip's @keyframes and 36 in the caret's. Now 0%, the hold's
  // end, the first keystroke (from where steps(33) types the rest), the last, and 100%.
  expect(stopsOf(svg)).toMatchObject({ scale: 5, translate: 5 });
  expect(svg).toContain("steps(33)");
});

test("a straight curve function is written as its two ends", () => {
  const model = scene({ size: [200, 100], duration: 2, title: "Straight" }, () =>
    shape({
      fill: "#000000",
      geometry: rect(10, 10),
      offset: track<readonly [number, number]>([0, 0]).to([100, 50], span(0.5, 1), {
        curve: (progress) => progress,
      }),
    }),
  );

  // Sampled, the curve is 16 linear pieces; on a line they are one: 0%, 25%, 75%, 100%.
  expect(stopsOf(emitSvg(model))).toEqual({ translate: 4 });
});

test("a key half a printed digit off the line goes, a key more than that stays", () => {
  expect(
    thinKeys(
      keysOf([
        [0, 0],
        [1, 1.0004],
        [2, 2],
      ]),
      2,
      "linear",
    ).map((key) => key.t),
  ).toEqual([0, 2]);
  expect(
    thinKeys(
      keysOf([
        [0, 0],
        [1, 1.0006],
        [2, 2],
      ]),
      2,
      "linear",
    ),
  ).toHaveLength(3);
  expect(
    thinKeys(
      keysOf([
        [0, 0],
        [1, 0.9994],
        [2, 2],
      ]),
      2,
      "linear",
    ),
  ).toHaveLength(3);
});

test("only linear runs merge as lines, and only holds as steps", () => {
  expect(
    thinKeys(
      keysOf([
        [0, 0, ease.out],
        [1, 1],
        [2, 2],
      ]),
      2,
      "linear",
    ),
  ).toHaveLength(3);
  expect(
    thinKeys(
      keysOf([
        [0, 0],
        [1, 1, ease.hold],
        [2, 2],
      ]),
      2,
      "linear",
    ),
  ).toHaveLength(3);
  expect(
    thinKeys(
      keysOf([
        [0, 0],
        [1, 1],
        [2, 2],
      ]),
      2,
      "holds",
    ),
  ).toHaveLength(3);
});

test("evenly spaced holds become one steps(n) key; uneven ones stay", () => {
  const even = thinKeys(
    keysOf([
      [0, 0, ease.hold],
      [1, 1, ease.hold],
      [2, 2, ease.hold],
      [3, 3],
    ]),
    3,
    "holds",
  );

  expect(even.map((key) => [key.t, key.ease])).toEqual([
    [0, ease.steps(3)],
    [3, ease.linear],
  ]);
  expect(
    thinKeys(
      keysOf([
        [0, 0, ease.hold],
        [1.1, 1, ease.hold],
        [2, 2, ease.hold],
        [3, 3],
      ]),
      3,
      "holds",
    ),
  ).toHaveLength(4);
  expect(
    thinKeys(
      keysOf([
        [0, 0, ease.hold],
        [1, 1.01, ease.hold],
        [2, 2, ease.hold],
        [3, 3],
      ]),
      3,
      "holds",
    ),
  ).toHaveLength(4);
});

test("keys that change which channels are set, or draw a stroke, are left alone", () => {
  const mixed: Array<Key> = [
    { t: 0, values: { x: 0 }, ease: ease.linear },
    { t: 1, values: { x: 1, y: 0 }, ease: ease.linear },
    { t: 2, values: { x: 2 }, ease: ease.linear },
  ];
  const drawn: Array<Key> = [0, 0.5, 1].map((draw, t) => ({
    t,
    values: { draw },
    ease: ease.linear,
  }));

  expect(thinKeys(mixed, 2, "linear")).toBe(mixed);
  expect(thinKeys(drawn, 2, "linear")).toBe(drawn);
});
