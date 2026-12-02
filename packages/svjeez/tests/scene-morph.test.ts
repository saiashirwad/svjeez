import { describe, expect, test } from "bun:test";
import {
  arrow,
  circle,
  ease,
  font,
  group,
  morph,
  path,
  rect,
  ref,
  scene,
  sequence,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import type { SceneElement } from "svjeez";
import {
  boxesOf,
  check,
  describe as describeScene,
  emitSvg,
  hitTest,
  isLane,
  SceneError,
  valueAt,
} from "svjeez/render";
import type { Model } from "svjeez/render";
import { mixGeometry } from "../src/model/geometry";
import { startTrace, stopTrace } from "../src/svg/traced";
import { readFileSync } from "node:fs";
import { fontFixture } from "../../../fixtures/fonts";

const mono = font(readFileSync(fontFixture("JetBrainsMono")));

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Test" }, build);

const find = (model: Model.Scene, key: string): Model.SceneNode => {
  const visit = (node: Model.SceneNode): Model.SceneNode | undefined =>
    node.key === key
      ? node
      : node.kind === "group"
        ? node.children.map(visit).find(Boolean)
        : undefined;

  const found = visit(model.root);

  if (!found) {
    throw new Error(`no node "${key}"`);
  }

  return found;
};

const lane = <T>(value: Model.Animated<T> | undefined): Model.Lane<T> => {
  if (value === undefined || !isLane(value)) {
    throw new Error("expected a lane");
  }

  return value;
};

const ends = <T>(value: Model.Animated<T> | undefined): [T, T] => {
  const { keys } = lane(value);

  return [keys[0].value, keys.at(-1)!.value];
};

const shapeNode = (model: Model.Scene, key: string): Model.ShapeNode => {
  const node = find(model, key);

  if (node.kind !== "shape") {
    throw new Error(`expected a shape, got a ${node.kind}`);
  }

  return node;
};

const labelTextThatChangesItsWordsCrossfadesTextThatKeeps = (words: string, x: number) =>
  text({ key: "t", font: mono, size: 10, fill: "#ffffff", at: [x, 20], anchor: "top-left" }, words);

const labelTextWhoseWordsComeBackInAChainReuses = (words: string) =>
  text({ key: "t", font: mono, size: 10, fill: "#ffffff", at: [0, 20], anchor: "top-left" }, words);

const atAChainOfStatesGoesThroughEachInTurn = (x: number) =>
  shape({ fill: "#000000", key: "a", geometry: rect(1, 1), at: [x, 0] });

const barsAStaggerStartsEachChangingSiblingLaterWithWhat = (h: number) =>
  ["a", "b", "c"].map((key) =>
    group({ key }, [
      shape({ fill: "#000000", key: "bar", geometry: rect(5, h) }),
      shape({ fill: "#000000", key: "dot", geometry: circle(h / 4) }),
    ]),
  );

const barsAStaggerFunctionGivesEachChangingSiblingItsOwn = (h: number) =>
  ["a", "b", "c"].map((key) => shape({ fill: "#000000", key, geometry: rect(5, h) }));

const barsEachMakesEveryChangingSiblingMoveForThatLong = (h: number) =>
  ["a", "b", "c"].map((key) => shape({ fill: "#000000", key, geometry: rect(5, h) }));

const barsEachStartsAtTheStaggerDelayWhenBothAre = (h: number) =>
  ["a", "b", "c"].map((key) => shape({ fill: "#000000", key, geometry: rect(5, h) }));

const barsEachThrowsWhenLongerThanTheSpanPastIt = (h: number) =>
  ["a", "b", "c"].map((key) => shape({ fill: "#000000", key, geometry: rect(5, h) }));

const buildEachThrowsWhenLongerThanTheSpanPastIt =
  (options: { stagger?: number; each: number }) => () =>
    made(() =>
      morph(
        barsEachThrowsWhenLongerThanTheSpanPastIt(10),
        barsEachThrowsWhenLongerThanTheSpanPastIt(20),
        span(1, 1),
        options,
      ),
    );

describe("morph", () => {
  test("a node in both states moves, resizes and recolors over the span", () => {
    const model = made(() =>
      morph(
        shape({
          key: "a",
          geometry: rect(10, 10),
          at: [0, 0],
          fill: "#ff0000",
        }),
        shape({
          key: "a",
          geometry: rect(40, 20),
          at: [50, 30],
          fill: "#0000ff",
        }),
        span(1, 2),
      ),
    );

    const a = shapeNode(model, "a");

    expect(ends(a.at)).toEqual([
      [0, 0],
      [50, 30],
    ]);
    expect(lane(a.at).keys.map((key) => key.t)).toEqual([0, 1, 3, 4]);
    expect(ends(a.geometry).map((g) => g.kind)).toEqual(["rect", "rect"]);
    expect(ends(a.fill)).toEqual([
      [1, 0, 0, 1],
      [0, 0, 1, 1],
    ]);
    expect(a.box).toEqual({ x: 0, y: 0, width: 10, height: 10 });
  });

  test("id acts as fallback key in morph() without explicit key, and duplicate sibling ids still throw", () => {
    const model = made(() =>
      morph(
        shape({ id: "dot", geometry: circle(4), at: [0, 0], anchor: "top-left", fill: "#ff0000" }),
        shape({
          id: "dot",
          geometry: rect(12, 12),
          at: [40, 20],
          fill: "#0000ff",
        }),
        span(0, 1),
      ),
    );

    const dot = shapeNode(model, "dot");

    expect(dot.id).toBe("dot");
    expect(boxesOf(model, 0).dot).toEqual({ x: 0, y: 0, width: 8, height: 8 });
    expect(boxesOf(model, 1).dot).toEqual({ x: 40, y: 20, width: 12, height: 12 });
    expect(ends(dot.fill)).toEqual([
      [1, 0, 0, 1],
      [0, 0, 1, 1],
    ]);

    expect(() =>
      made(() =>
        group([
          shape({ id: "dup", geometry: circle(4), fill: "#ff0000" }),
          shape({ id: "dup", geometry: circle(4), fill: "#0000ff" }),
        ]),
      ),
    ).toThrow('Two nodes have the id "dup"');
  });

  test("a shape that changes kind morphs as matched paths", () => {
    const a = shapeNode(
      made(() =>
        morph(
          shape({ key: "a", geometry: circle(10), fill: "#ff0000" }),
          shape({ key: "a", geometry: rect(40, 20, { radius: 6 }), fill: "#ff0000" }),
          span(0, 1),
        ),
      ),
      "a",
    );

    const [from, to] = ends(a.geometry);

    expect([from.kind, to.kind]).toEqual(["path", "path"]);
    expect(a.fill).toEqual([1, 0, 0, 1]);
  });

  test("rotate and scale come from each state, around the first state's origin", () => {
    const model = made(() =>
      morph(
        shape({ fill: "#000000", key: "a", geometry: rect(10, 10) }),
        shape({ fill: "#000000", key: "a", geometry: rect(20, 10), rotate: 90 }),
        span(0, 1),
      ),
    );

    const [layer] = shapeNode(model, "a").layers;

    expect(ends(layer!.rotate)).toEqual([0, 90]);
    const box = boxesOf(model, 2).a!;

    expect(box.x).toBeCloseTo(5);
    expect(box.y).toBeCloseTo(-5);
    expect(box.width).toBeCloseTo(10);
    expect(box.height).toBeCloseTo(20);
  });

  test("a node only in after enters, one only in before exits, by the recipes given", () => {
    const model = made(() =>
      morph(
        shape({ fill: "#000000", key: "old", geometry: rect(10, 10) }),
        shape({ fill: "#000000", key: "new", geometry: rect(10, 10) }),
        span(1, 1),
        { enter: { opacity: 0, scale: 0.5 } },
      ),
    );

    const [enterLayer] = shapeNode(model, "new").layers;
    const [exitLayer] = shapeNode(model, "old").layers;

    expect(ends(enterLayer!.opacity)).toEqual([0, 1]);
    expect(ends(enterLayer!.scale)).toEqual([
      [0.5, 0.5],
      [1, 1],
    ]);
    expect(ends(exitLayer!.opacity)).toEqual([1, 0]);
    expect(exitLayer!.scale).toEqual([1, 1]);
  });

  test("paint order follows after, with each exiting node kept where it was", () => {
    const model = made(() =>
      morph(
        [
          shape({ fill: "#000000", key: "a", geometry: rect(1, 1) }),
          shape({ fill: "#000000", key: "gone", geometry: rect(1, 1) }),
        ],
        [
          shape({ fill: "#000000", key: "b", geometry: rect(1, 1) }),
          shape({ fill: "#000000", key: "a", geometry: rect(1, 1) }),
        ],
        span(0, 1),
      ),
    );

    expect(model.root.children.map((node) => node.key)).toEqual(["b", "a", "gone"]);
  });

  test("groups match recursively, by key path", () => {
    const model = made(() =>
      morph(
        group({ key: "g" }, [
          shape({ fill: "#000000", key: "dot", geometry: circle(2), anchor: "center", at: [0, 0] }),
        ]),
        group({ key: "g", at: [10, 0] }, [
          shape({ fill: "#000000", key: "dot", geometry: circle(2), anchor: "center", at: [5, 5] }),
        ]),
        span(0, 1),
      ),
    );

    expect(ends(find(model, "g").at)).toEqual([
      [0, 0],
      [10, 0],
    ]);
    expect(ends(find(model, "g/dot").at)).toEqual([
      [0, 0],
      [5, 5],
    ]);
  });

  test("text that changes its words crossfades; text that keeps them moves", () => {
    const same = made(() =>
      morph(
        labelTextThatChangesItsWordsCrossfadesTextThatKeeps("one", 0),
        labelTextThatChangesItsWordsCrossfadesTextThatKeeps("one", 30),
        span(0, 1),
      ),
    );

    expect(find(same, "t").kind).toBe("text");

    const changed = made(() =>
      morph(
        labelTextThatChangesItsWordsCrossfadesTextThatKeeps("one", 0),
        labelTextThatChangesItsWordsCrossfadesTextThatKeeps("two", 30),
        span(0, 1),
      ),
    );
    const g = find(changed, "t");

    if (g.kind !== "group") {
      throw new Error("expected a group");
    }
    expect(ends(g.at)).toEqual([
      [0, 20],
      [30, 20],
    ]);
    expect(g.children.map((child) => child.key)).toEqual(["t/0", "t/1"]);
    expect(g.children.map((child) => ends(child.layers[0]!.opacity))).toEqual([
      [1, 0],
      [0, 1],
    ]);
  });

  test("text whose words come back in a chain reuses the run that drew them", () => {
    const model = made(() =>
      morph.between(["one", "two", "one", "two"].map(labelTextWhoseWordsComeBackInAChainReuses), [
        span(0, 1),
        span(1.5, 1),
        span(3, 0.5),
      ]),
    );

    const g = find(model, "t");

    if (g.kind !== "group") {
      throw new Error("expected a group");
    }
    expect(g.children.map((child) => child.key)).toEqual(["t/0", "t/1"]);
    expect(
      g.children.map((child) => lane(child.layers[0]!.opacity).keys.map((key) => key.value)),
    ).toEqual([
      [1, 0, 0, 1, 1, 0, 0],
      [0, 1, 1, 0, 0, 1, 1],
    ]);
  });

  test("a chain of states goes through each in turn, and inside a sequence on its clock", () => {
    const chain = shapeNode(
      made(
        () =>
          morph.between(
            [
              atAChainOfStatesGoesThroughEachInTurn(0),
              atAChainOfStatesGoesThroughEachInTurn(10),
              atAChainOfStatesGoesThroughEachInTurn(20),
            ],
            [span(0, 1), span(2, 1)],
          ),
        4,
      ),
      "a",
    );

    expect(lane(chain.at).keys.map((key) => [key.t, key.value[0]])).toEqual([
      [0, 0],
      [1, 10],
      [2, 10],
      [3, 20],
      [4, 20],
    ]);

    const placed = shapeNode(
      made(() =>
        sequence({ when: span(1) }, [
          morph(
            atAChainOfStatesGoesThroughEachInTurn(0),
            atAChainOfStatesGoesThroughEachInTurn(10),
            span(1, 1),
          ),
        ]),
      ),
      "a",
    );

    expect(lane(placed.at).keys.map((key) => key.t)).toEqual([0, 2, 3, 4]);
  });

  test("a spring moves geometry and points, and colors take the default curve", () => {
    const a = shapeNode(
      made(() =>
        morph(
          shape({ key: "a", geometry: circle(10), fill: "#ff0000" }),
          shape({
            key: "a",
            geometry: rect(30, 20),
            at: [40, 0],
            fill: "#00ff00",
          }),
          span(0, 3),
          { curve: ease.spring({ stiffness: 170, damping: 14 }) },
        ),
      ),
      "a",
    );

    expect(lane(a.at).keys.length).toBeGreaterThan(4);
    expect(Math.max(...lane(a.at).keys.map((key) => key.value[0]))).toBeGreaterThan(40);
    expect(lane(a.geometry).keys.length).toBeGreaterThan(4);
    expect(lane(a.fill).keys[1].ease).toEqual(ease.out);
  });

  test("morph.between takes a curve per transition", () => {
    const a = shapeNode(
      made(() =>
        morph.between(
          [
            shape({
              key: "a",
              geometry: rect(10, 10),
              at: [0, 0],
              fill: "#ff0000",
            }),
            shape({
              key: "a",
              geometry: rect(10, 10),
              at: [10, 0],
              fill: "#ff0000",
            }),
            shape({
              key: "a",
              geometry: rect(10, 10),
              at: [20, 0],
              fill: "#ff0000",
            }),
          ],
          [span(0, 1), span(2, 1)],
          { curve: [ease.linear, ease.in] },
        ),
      ),
      "a",
    );

    const { keys } = lane(a.at);

    expect([keys[1].ease, keys[3]!.ease]).toEqual([ease.linear, ease.in]);
  });

  test("a morph and a track take the same default curve", () => {
    const morphed = shapeNode(
      made(() =>
        morph(
          shape({ key: "a", geometry: circle(10), fill: "#ff0000" }),
          shape({ key: "a", geometry: circle(10), fill: "#00ff00" }),
          span(0, 1),
        ),
      ),
      "a",
    );

    expect(lane(morphed.fill).keys[1].ease).toEqual(ease.out);

    const moved = shapeNode(
      made(() =>
        shape({
          key: "b",
          geometry: circle(10),
          fill: "#ff0000",
          at: track([0, 0] as const).to([10, 0] as const, span(0, 1)),
          anchor: "top-left",
        }),
      ),
      "b",
    );

    expect(lane(moved.at).keys[1].ease).toEqual(ease.out);
  });

  test("a stagger starts each changing sibling later, with what it holds, and all end by the span's end", () => {
    const model = made(() =>
      morph(
        barsAStaggerStartsEachChangingSiblingLaterWithWhat(10),
        barsAStaggerStartsEachChangingSiblingLaterWithWhat(20),
        span(1, 1),
        { stagger: 0.25 },
      ),
    );
    const times = (key: string) => lane(shapeNode(model, key).geometry).keys.map((k) => k.t);

    expect(times("a/bar")).toEqual([0, 1, 1.5, 4]);
    expect(times("a/dot")).toEqual([0, 1, 1.5, 4]);
    expect(times("c/bar")).toEqual([0, 1.5, 2, 4]);
    expect(() =>
      made(() =>
        morph(
          barsAStaggerStartsEachChangingSiblingLaterWithWhat(10),
          barsAStaggerStartsEachChangingSiblingLaterWithWhat(20),
          span(1, 1),
          { stagger: 0.5 },
        ),
      ),
    ).toThrow("delays the last of the 3 things");
  });

  test("a stagger function gives each changing sibling its own delay, and must return 0 or more", () => {
    const model = made(() =>
      morph(
        barsAStaggerFunctionGivesEachChangingSiblingItsOwn(10),
        barsAStaggerFunctionGivesEachChangingSiblingItsOwn(20),
        span(1, 1),
        { stagger: (i, count) => (count - 1 - i) * 0.25 },
      ),
    );

    const times = (key: string) => lane(shapeNode(model, key).geometry).keys.map((k) => k.t);

    expect(times("c")).toEqual([0, 1, 1.5, 4]);
    expect(times("a")).toEqual([0, 1.5, 2, 4]);
    expect(() =>
      made(() =>
        morph(
          barsAStaggerFunctionGivesEachChangingSiblingItsOwn(10),
          barsAStaggerFunctionGivesEachChangingSiblingItsOwn(20),
          span(1, 1),
          { stagger: () => -1 },
        ),
      ),
    ).toThrow("delay of 0 or more seconds");
  });

  test("each makes every changing sibling move for that long, spread over the span without a stagger", () => {
    const model = made(() =>
      morph(
        barsEachMakesEveryChangingSiblingMoveForThatLong(10),
        barsEachMakesEveryChangingSiblingMoveForThatLong(20),
        span(1, 1),
        { each: 0.4 },
      ),
    );
    const times = (key: string) => lane(shapeNode(model, key).geometry).keys.map((k) => k.t);

    for (const [key, start] of [
      ["a", 1],
      ["b", 1.3],
      ["c", 1.6],
    ] as const) {
      const [, from, to] = times(key);

      expect(from).toBeCloseTo(start, 5);
      expect(to).toBeCloseTo(start + 0.4, 5);
    }
  });

  test("each starts at the stagger delay when both are given", () => {
    const model = made(() =>
      morph(
        barsEachStartsAtTheStaggerDelayWhenBothAre(10),
        barsEachStartsAtTheStaggerDelayWhenBothAre(20),
        span(1, 1),
        { stagger: 0.25, each: 0.4 },
      ),
    );
    const times = (key: string) => lane(shapeNode(model, key).geometry).keys.map((k) => k.t);

    expect(times("a").slice(1, 3)).toEqual([1, 1.4]);
    expect(times("c")[1]).toBeCloseTo(1.5, 5);
    expect(times("c")[2]).toBeCloseTo(1.9, 5);
  });

  test("each throws when longer than the span, past it with the stagger, or not above 0", () => {
    expect(buildEachThrowsWhenLongerThanTheSpanPastIt({ each: 1.5 })).toThrow("longer than its");
    expect(buildEachThrowsWhenLongerThanTheSpanPastIt({ stagger: 0.4, each: 0.5 })).toThrow(
      "ends after the",
    );

    for (const each of [0, -1, Number.NaN]) {
      expect(buildEachThrowsWhenLongerThanTheSpanPastIt({ each })).toThrow("more than 0 seconds");
    }
  });

  test("a track the states agree on is kept; one that differs between states throws, naming the key", () => {
    const spin = track(0).to(90, span(0, 1));

    const kept = shapeNode(
      made(() =>
        morph(
          shape({ fill: "#000000", key: "a", geometry: rect(1, 1), rotate: spin }),
          shape({
            fill: "#000000",
            key: "a",
            geometry: rect(1, 1),
            rotate: spin,
            at: [5, 0],
          }),
          span(2, 1),
        ),
      ),
      "a",
    );

    expect(ends(kept.layers[0]!.rotate)).toEqual([0, 90]);

    expect(() =>
      made(() =>
        morph(
          shape({ fill: "#000000", key: "a", geometry: rect(1, 1), rotate: spin }),
          shape({ fill: "#000000", key: "a", geometry: rect(1, 1), rotate: 45 }),
          span(2, 1),
        ),
      ),
    ).toThrow(`morph() can't blend the rotate of shape() "a"`);
  });

  test("errors name the key and say what to write", () => {
    expect(() =>
      made(() =>
        morph(
          shape({ fill: "#000000", key: "a", geometry: rect(1, 1) }),
          text({ key: "a", font: mono, size: 10, fill: "#ffffff" }, "x"),
          span(0, 1),
        ),
      ),
    ).toThrow(`morph() can't turn the node keyed "a" from a shape into a text`);

    expect(() =>
      made(() =>
        morph(
          shape({ fill: "#000000", geometry: rect(1, 1) }),
          text({ font: mono, size: 10, fill: "#ffffff" }, "x"),
          span(0, 1),
        ),
      ),
    ).toThrow("matched by its place among its siblings");

    expect(() =>
      made(() =>
        morph(
          [shape({ fill: "#000000", geometry: rect(1, 1) })],
          [
            shape({ fill: "#000000", geometry: rect(1, 1) }),
            shape({ fill: "#000000", geometry: rect(2, 2) }),
          ],
          span(0, 1),
        ),
      ),
    ).toThrow("the states have 1, 2 nodes with no key");

    expect(() =>
      made(() =>
        morph(
          shape({ key: "a", geometry: rect(1, 1), stroke: { paint: "#ffffff", cap: "round" } }),
          shape({ key: "a", geometry: rect(1, 1), stroke: { paint: "#ffffff" } }),
          span(0, 1),
        ),
      ),
    ).toThrow(`morph() can't blend shape() "a": its stroke's cap`);

    expect(() =>
      morph.between(
        [shape({ fill: "#000000", geometry: rect(1, 1) }), null, null],
        [span(0, 2), span(1, 1)],
      ),
    ).toThrow("span 2 starts at 1s, before span 1 ends at 2s");
    expect(() => morph.between([null, null], [])).toThrow("one span per transition");
  });

  test("the SVG is a plain animated picture", () => {
    const out = emitSvg(
      made(() =>
        morph(
          shape({
            key: "a",
            geometry: circle(10),
            anchor: "center",
            at: [20, 20],
            fill: "#ff0000",
          }),
          shape({
            key: "a",
            geometry: rect(40, 20),
            at: [60, 30],
            fill: "#0000ff",
          }),
          span(1, 1),
        ),
      ),
    );

    expect(out).toContain('attributeName="d"');
    expect(out).toContain("@keyframes");
  });
});

describe("morph ids", () => {
  test("a node keeps the id its states agree on", () => {
    const model = made(() =>
      group([
        morph(
          shape({
            key: "a",
            id: "shape",
            geometry: rect(10, 10),
            at: [0, 0],
            fill: "#ff0000",
          }),
          shape({
            key: "a",
            id: "shape",
            geometry: rect(40, 20),
            at: [50, 30],
            fill: "#0000ff",
          }),
          span(1, 2),
        ),
        arrow({
          key: "link",
          from: ref("shape").right,
          to: [100, 20],
          stroke: { paint: "#000000" },
        }),
      ]),
    );

    expect(shapeNode(model, "a").id).toBe("shape");
    expect(emitSvg(model, { ids: true })).toContain('data-svz-id="shape"');
  });

  test("states with different ids fail", () => {
    expect(() =>
      made(() =>
        morph(
          shape({ key: "a", id: "one", geometry: rect(10, 10), fill: "#ff0000" }),
          shape({ key: "a", id: "two", geometry: rect(40, 20), fill: "#0000ff" }),
          span(1, 2),
        ),
      ),
    ).toThrow(SceneError);
  });
});

describe("different paths", () => {
  const one = path.parse("M0 0 C5 5 10 5 10 0 L10 10 Z");
  const two = path.parse("M0 0 L10 0 L10 10 Z M20 20 L30 20 L30 30 L20 30 Z");
  const times = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4];

  const readers = (model: Model.Scene, key: string) => {
    const node = shapeNode(model, key);

    for (const t of times) {
      const drawn = valueAt(node.geometry, t, mixGeometry);

      expect(drawn.kind).toBe("path");
      expect(boxesOf(model, t)[key]!.width).toBeGreaterThan(0);
    }

    expect(() => describeScene(model, times)).not.toThrow();
    expect(() => check(model).problems).not.toThrow();
    expect(() => emitSvg(model)).not.toThrow();
  };

  test("a morph between two paths of other shapes blends at every time", () => {
    readers(
      made(() =>
        morph(
          shape({ key: "a", geometry: one, fill: "#ff0000" }),
          shape({ key: "a", geometry: two, fill: "#0000ff" }),
          span(1, 2),
        ),
      ),
      "a",
    );
  });

  test("a track through paths, a rect and a circle blends at every time, stepped too", () => {
    readers(
      made(() =>
        shape({
          key: "a",
          geometry: track(rect(10, 10))
            .to(two, span(0, 1))
            .to(circle(5), span(1, 1), { curve: ease.steps(3) })
            .to(one, span(2, 1)),
          fill: "#ff0000",
        }),
      ),
      "a",
    );
  });

  test("paths with other fill rules don't blend", () => {
    const contours: Array<Model.Contour> = [
      {
        start: [0, 0],
        curves: [
          [
            [1, 0],
            [2, 0],
            [3, 0],
          ],
        ],
        closed: true,
      },
    ];

    const nonzero: Model.Geometry = { kind: "path", rule: "nonzero", contours };

    expect(() => mixGeometry(nonzero, { ...nonzero, rule: "evenodd" }, 0.5, "a")).toThrow(
      "This is a bug in svjeez",
    );
  });
});

const pictureBoxesAndHitTests = () =>
  made(() =>
    group([
      shape({ fill: "#000000", key: "back", geometry: rect(200, 100) }),
      group({ key: "card", at: [50, 20] }, [
        shape({ fill: "#000000", key: "face", geometry: rect(40, 40) }),
        shape({ fill: "#000000", key: "pip", geometry: circle(5), anchor: "center", at: [20, 20] }),
      ]),
      shape({ fill: "#000000", key: "ghost", geometry: rect(200, 100), opacity: 0 }),
      shape({
        fill: "#000000",
        key: "mover",
        geometry: rect(10, 10),
        at: track<Model.Vec>([150, 10]).to([150, 70], span(0, 1)),
      }),
    ]),
  );

describe("boxes and hit tests", () => {
  test("boxesOf places every node in the scene's coordinates, at rest or at a time", () => {
    const boxes = boxesOf(pictureBoxesAndHitTests());

    expect(boxes.root).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    expect(boxes["card"]).toEqual({ x: 50, y: 20, width: 40, height: 40 });
    expect(boxes["card/pip"]).toEqual({ x: 65, y: 35, width: 10, height: 10 });
    expect(boxesOf(pictureBoxesAndHitTests(), 2).mover).toEqual({
      x: 150,
      y: 70,
      width: 10,
      height: 10,
    });
  });

  test("hitTest finds the deepest, topmost node shown under a point", () => {
    const model = pictureBoxesAndHitTests();

    expect(hitTest(model, [70, 40])?.key).toBe("card/pip");
    expect(hitTest(model, [52, 22])?.key).toBe("card/face");
    expect(hitTest(model, [5, 5])?.key).toBe("back");
    expect(hitTest(model, [155, 15])?.key).toBe("mover");
    expect(hitTest(model, [155, 15], 2)?.key).toBe("back");
    expect(hitTest(model, [500, 500])).toBeUndefined();
  });
});

const writtenMorphSource = () => {
  startTrace({ within: import.meta.dir });
  let a: SceneElement;
  try {
    a = shape({ key: "a", fill: "#000000", geometry: rect(1, 1) });
  } finally {
    stopTrace();
  }
  const b = shape({ key: "b", fill: "#000000", geometry: rect(1, 1) });

  return made(() => group([a, b]));
};

describe("source locations", () => {
  test("tracing records where each element was written, and lowering carries it", () => {
    const model = writtenMorphSource();

    expect(find(model, "a").source?.file).toContain("scene-morph.test.ts");
    expect(find(model, "a").source?.line).toBeGreaterThan(0);
    expect(find(model, "b").source).toBeUndefined();
  });

  test("the SVG backend writes keys and sources only when asked", () => {
    const model = writtenMorphSource();

    expect(emitSvg(model)).not.toContain("data-");
    const out = emitSvg(model, { sources: true });

    expect(out).toMatch(/data-key="a" data-source="[^"]*scene-morph\.test\.ts:\d+:\d+"/);
    expect(out).toContain('data-key="b"');
  });

  test("a morph's node keeps the source of the first state it is in", () => {
    startTrace({ within: import.meta.dir });

    try {
      const first = shape({ key: "a", fill: "#000000", geometry: rect(1, 1) });
      const second = shape({ key: "a", fill: "#000000", geometry: rect(2, 2) });
      const model = made(() => morph(first, second, span(0, 1)));
      const firstLine = find(
        made(() => first),
        "a",
      ).source!.line;

      expect(find(model, "a").source?.line).toBe(firstLine);
      expect(hitTest(model, [0.5, 0.5])?.source?.line).toBe(firstLine);
    } finally {
      stopTrace();
    }
  });
});

const cardMorphBetweenContainers = (key: string, width = 40) =>
  shape({ key, geometry: rect(width, 20), fill: "#123456" });

const movingMorphBetweenContainers = (a: SceneElement, b: SceneElement): Model.Scene =>
  scene({ size: [200, 100], duration: 4, title: "Test" }, () => morph(a, b, span(1, 2)));

const clippedANodeThatWouldLeaveAContainerThatClips = (left: Array<string>, right: Array<string>) =>
  stack({ key: "board", direction: "row", gap: 20 }, [
    stack(
      { key: "todo", gap: 10, width: 60, clip: rect(60, 60) },
      left.map((key) => cardMorphBetweenContainers(key)),
    ),
    stack(
      { key: "doing", gap: 10, width: 60 },
      right.map((key) => cardMorphBetweenContainers(key)),
    ),
  ]);

const boardMorphBetweenContainers = (left: Array<string>, right: Array<string>) =>
  stack({ key: "board", direction: "row", gap: 20 }, [
    stack(
      { key: "todo", gap: 10, width: 60 },
      left.map((key) => cardMorphBetweenContainers(key)),
    ),
    stack(
      { key: "doing", gap: 10, width: 60 },
      right.map((key) => cardMorphBetweenContainers(key)),
    ),
  ]);

describe("morph between containers", () => {
  test("a key that changes containers travels from its old box to its new one, above the columns", () => {
    const model = movingMorphBetweenContainers(
      boardMorphBetweenContainers(["a", "b"], ["c"]),
      boardMorphBetweenContainers(["b"], ["c", "a"]),
    );

    const at = (t: number): [number, number] => {
      const box = boxesOf(model, t)["board/doing/a"];

      if (!box) {
        throw new Error("board/doing/a has no box");
      }

      return [box.x, box.y];
    };

    const [from, mid, to] = [at(0), at(2), at(4)];

    expect(from[0]).toBeLessThan(to[0]);
    expect(to[1]).toBeGreaterThan(from[1]);
    expect(mid[0]).toBeGreaterThan(from[0]);
    expect(mid[0]).toBeLessThan(to[0]);
    expect(mid[1]).toBeGreaterThan(from[1]);
    expect(mid[1]).toBeLessThan(to[1]);
  });

  test("it moves instead of fading, and siblings reflow by moving", () => {
    const model = movingMorphBetweenContainers(
      boardMorphBetweenContainers(["a", "b"], ["c"]),
      boardMorphBetweenContainers(["b"], ["c", "a"]),
    );
    const a = find(model, "board/doing/a");
    const b = find(model, "board/todo/b");

    expect(a.layers).toHaveLength(0);
    expect(isLane(a.at)).toBe(true);
    expect(b.layers).toHaveLength(0);
    expect(isLane(b.at)).toBe(true);
  });

  test("the travelling node is drawn after both containers", () => {
    const model = movingMorphBetweenContainers(
      boardMorphBetweenContainers(["a"], []),
      boardMorphBetweenContainers([], ["a"]),
    );
    const root = find(model, "board");

    if (root.kind !== "group") {
      throw new Error("board is not a group");
    }

    expect(root.children.map((child) => child.key)).toEqual([
      "board/todo",
      "board/doing",
      "board/doing/a",
    ]);
  });

  test("a key that repeats inside a state keeps matching per parent", () => {
    const model = movingMorphBetweenContainers(
      boardMorphBetweenContainers(["a"], ["a"]),
      boardMorphBetweenContainers([], ["a"]),
    );
    const todo = find(model, "board/todo/a");

    expect(todo.layers.length).toBeGreaterThan(0);
    expect(isLane(find(model, "board/doing/a").layers[0]?.opacity)).toBe(false);
  });

  test("a node that would leave a container that clips fades out and in instead of travelling", () => {
    const model = movingMorphBetweenContainers(
      clippedANodeThatWouldLeaveAContainerThatClips(["a"], []),
      clippedANodeThatWouldLeaveAContainerThatClips([], ["a"]),
    );

    expect(find(model, "board/todo/a").layers.length).toBeGreaterThan(0);
    expect(find(model, "board/doing/a").layers.length).toBeGreaterThan(0);
  });
});
