import { describe, expect, test } from "bun:test";
import { circle, group, morph, rect, ref, scene, shape, span } from "svjeez";
import type { SceneElement } from "svjeez";
import { isLane, valueAt } from "svjeez/render";
import type { Model } from "svjeez/render";
import { blendNumber, blendVec } from "../src/model/sample";

const made = (build: () => SceneElement): Model.Scene =>
  scene({ size: [100, 40], duration: 1, title: "Keys" }, build);

const keysOfKey = (model: Model.Scene) => model.root.children.map((node) => node.key);

const badRefusesAnythingElseNamingTheNode = (key: string) =>
  made(() => group([shape({ key, geometry: circle(2), fill: "#000000" })]));

const dotLists = (key: number | string, x = 0) =>
  shape({ key, geometry: rect(4, 4), at: [x, 0], fill: "#000000" });

const groupOfLists = (model: Model.Scene): Model.GroupNode => {
  const [g] = model.root.children;

  if (g?.kind !== "group") {
    throw new Error("expected a group");
  }

  return g;
};

const xAtMorphKeepsAListSNodeOneNodeWhen = (node: Model.SceneNode, t: number): number =>
  valueAt(node.at, t, blendVec, node.key)[0];

const opacityAtMorphKeepsAListSNodeOneNodeWhen = (node: Model.SceneNode, t: number): number =>
  valueAt(node.layers[0]?.opacity ?? 1, t, blendNumber, node.key);

const byKeyMorphKeepsAListSNodeOneNodeWhen = (g: Model.GroupNode) =>
  new Map(g.children.map((node) => [node.key, node]));

const twoLists = (xs: Array<number>, ys: Array<number>, dx = 0) =>
  group([xs.map((x) => dotLists(x, x * 10 + dx)), ys.map((y) => dotLists(y, y * 10 + 50 + dx))]);

const withId = () => shape({ id: "abc", geometry: circle(2), fill: "#000000" });
const keyed = () => shape({ key: "abc", geometry: circle(2), fill: "#000000" });

describe("key", () => {
  test("takes a number, as React does, and reads it as its text", () => {
    const model = made(() =>
      group([
        [2021, 2022].map((year) => shape({ key: year, geometry: circle(2), fill: "#000000" })),
        shape({ key: 0, geometry: circle(2), fill: "#000000" }),
      ]),
    );

    expect(keysOfKey(model)).toEqual(["2021", "2022", "0"]);
  });

  test("a number and the same text are one key", () => {
    expect(() =>
      made(() =>
        group([
          shape({ key: 1, geometry: circle(2), fill: "#000000" }),
          shape({ key: "1", geometry: circle(2), fill: "#000000" }),
        ]),
      ),
    ).toThrow('Two nodes are both keyed "1"');
  });

  test("an explicit key wins over an id's local name, whichever sibling comes first", () => {
    const model = made(() => group([withId(), keyed()]));

    expect(model.root.children.map((node) => node.id)).toEqual(["abc", undefined]);
    expect(() => made(() => group([keyed(), withId()]))).not.toThrow();
    expect(() => made(() => group([keyed(), keyed()]))).toThrow('Two nodes are both keyed "abc"');
  });

  test("an explicit key never collides with the position of an unkeyed sibling", () => {
    const model = made(() =>
      group([
        shape({ geometry: circle(2), fill: "#000000" }),
        shape({ geometry: circle(2), fill: "#000000" }),
        shape({ key: 1, geometry: circle(2), fill: "#000000" }),
      ]),
    );

    expect(new Set(keysOfKey(model)).size).toBe(3);
  });

  test("refuses anything else, naming the node", () => {
    // SAFETY: a loosely typed scene can hand the compiler a key that is neither a string nor a number.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
    const wrong = [{}, true, Number.NaN, null] as Array<never>;

    for (const key of wrong) {
      expect(() => badRefusesAnythingElseNamingTheNode(key)).toThrow(
        "A key is a string or a number",
      );
    }
  });

  describe("lists", () => {
    test("two lists in one parent can both key from 0", () => {
      const model = made(() => twoLists([0, 1], [0, 1]));

      expect(keysOfKey(model)).toEqual(["0", "1", "0~1", "1~1"]);
    });

    test("keys stay as written when they don't collide", () => {
      const model = made(() => twoLists([0, 1], [2, 3]));

      expect(keysOfKey(model)).toEqual(["0", "1", "2", "3"]);
    });

    test("a key repeated inside one list is still an error", () => {
      expect(() => made(() => twoLists([0, 0], [1]))).toThrow('Two nodes are both keyed "0"');
      expect(() => made(() => twoLists([1], [0, 0]))).toThrow('Two nodes are both keyed "0"');
      expect(() => made(() => twoLists([0], [0, 0]))).toThrow('Two nodes are both keyed "0"');
    });

    test("a key repeated between plain siblings, or a plain sibling and a list, is an error", () => {
      expect(() => made(() => group([dotLists(0), dotLists(0)]))).toThrow(
        'Two nodes are both keyed "0"',
      );

      expect(() => made(() => group([dotLists(0), [0].map((k) => dotLists(k))]))).toThrow(
        'Two nodes are both keyed "0"',
      );
    });

    test("a key unique in its parent is found by part() even in a later list", () => {
      const box = ref();

      const model = made(() =>
        group([
          group({ ref: box }, [
            ["agent"].map((k) => dotLists(k, 0)),
            ["lint", "test"].map((k, i) => dotLists(k, 20 + i * 20)),
          ]),
          shape({
            key: "pin",
            geometry: circle(1),
            at: box.part("lint").center,
            anchor: "top-left",
            fill: "#000000",
          }),
        ]),
      );

      expect(keysOfKey(model)).toEqual(["#0", "pin"]);
      // "lint" covers [20, 0] to [24, 4]; the pin's box starts at its center.
      expect(model.root.children[1]!.at).toEqual([23, 3]);
    });

    test("part() of a key two lists share is ambiguous", () => {
      const box = ref();

      expect(() =>
        made(() =>
          group([
            group({ ref: box }, [
              [0, 1].map((k) => dotLists(k, k * 10)),
              [0].map((k) => dotLists(k, 50)),
            ]),
            shape({
              key: "pin",
              geometry: circle(1),
              at: box.part("0").center,
              anchor: "top-left",
              fill: "#000000",
            }),
          ]),
        ),
      ).toThrow(
        'ref().part("0").center is ambiguous: lists in group() each hold a part keyed "0". They are "0", "0~1".',
      );
    });

    test("morph tweens two mapped lists in one parent by their keys", () => {
      const model = made(() =>
        morph(twoLists([0, 1], [0, 1]), twoLists([0, 1], [0, 1], 100), span(0, 1)),
      );
      const g = groupOfLists(model);

      // One node per key, not an exit and an enter for each: the states matched.
      expect(g.children.map((node) => node.key)).toEqual(["#0/0", "#0/1", "#0/0~1", "#0/1~1"]);

      const ends = g.children.map((node) => {
        if (!isLane(node.at)) {
          throw new Error(`${node.key} doesn't move`);
        }

        return [node.at.keys[0].value[0], node.at.keys.at(-1)!.value[0]];
      });

      expect(ends).toEqual([
        [0, 100],
        [10, 110],
        [50, 150],
        [60, 160],
      ]);
    });

    describe("morph keeps a list's node one node when another list drops its key", () => {
      test("the second list's 0 tweens from where it was to where it goes", () => {
        // Both lists hold 0 in the first state; only the second does in the last.
        const model = made(() => morph(twoLists([0, 1], [0]), twoLists([1], [0], 100), span(0, 1)));
        const nodes = byKeyMorphKeepsAListSNodeOneNodeWhen(groupOfLists(model));

        expect([...nodes.keys()]).toEqual(["#0/0", "#0/1", "#0/0~1"]);

        const second = nodes.get("#0/0~1")!;
        const kept = nodes.get("#0/1")!;

        expect(xAtMorphKeepsAListSNodeOneNodeWhen(second, 0)).toBe(50);
        expect(xAtMorphKeepsAListSNodeOneNodeWhen(second, 1)).toBe(150);
        // Midway it has moved as far as the first list's 1, which moves by the same 100: one tween, not a swap.
        const moved = xAtMorphKeepsAListSNodeOneNodeWhen(kept, 0.5) - 10;

        expect(moved).toBeGreaterThan(0);
        expect(moved).toBeLessThan(100);
        expect(xAtMorphKeepsAListSNodeOneNodeWhen(second, 0.5)).toBeCloseTo(50 + moved, 6);
        expect(opacityAtMorphKeepsAListSNodeOneNodeWhen(second, 0.5)).toBe(1);
      });

      test("the same holds when the first list gains the key instead", () => {
        const model = made(() => morph(twoLists([1], [0]), twoLists([0, 1], [0], 100), span(0, 1)));
        const nodes = byKeyMorphKeepsAListSNodeOneNodeWhen(groupOfLists(model));

        // The second list wrote 0 first, so it keeps the key; the first list's 0 is told apart.
        expect([...nodes.keys()]).toEqual(["#0/0~0", "#0/1", "#0/0"]);
        const second = nodes.get("#0/0")!;

        expect(xAtMorphKeepsAListSNodeOneNodeWhen(second, 0)).toBe(50);
        expect(xAtMorphKeepsAListSNodeOneNodeWhen(second, 1)).toBe(150);
        expect(opacityAtMorphKeepsAListSNodeOneNodeWhen(second, 0.5)).toBe(1);
        // The first list's 0 is new: it enters, at its own place.
        const first = nodes.get("#0/0~0")!;

        expect(opacityAtMorphKeepsAListSNodeOneNodeWhen(first, 0)).toBe(0);
        expect(opacityAtMorphKeepsAListSNodeOneNodeWhen(first, 1)).toBe(1);
        expect(xAtMorphKeepsAListSNodeOneNodeWhen(first, 1)).toBe(100);
      });

      test("one list keeps its keys as written, even when its place moves", () => {
        const model = made(() =>
          morph(
            group([0, 1].map((k) => dotLists(k, k * 10))),
            group([dotLists("title", 0), [0, 1].map((k) => dotLists(k, k * 10 + 100))]),
            span(0, 1),
          ),
        );

        const nodes = byKeyMorphKeepsAListSNodeOneNodeWhen(groupOfLists(model));

        expect([...nodes.keys()]).toEqual(["#0/title", "#0/0", "#0/1"]);
        expect(xAtMorphKeepsAListSNodeOneNodeWhen(nodes.get("#0/1")!, 0)).toBe(10);
        expect(xAtMorphKeepsAListSNodeOneNodeWhen(nodes.get("#0/1")!, 1)).toBe(110);
        expect(opacityAtMorphKeepsAListSNodeOneNodeWhen(nodes.get("#0/1")!, 0.5)).toBe(1);
      });

      test("the first list's 0, which leaves, still exits", () => {
        const model = made(() => morph(twoLists([0, 1], [0]), twoLists([1], [0], 100), span(0, 1)));
        const first = byKeyMorphKeepsAListSNodeOneNodeWhen(groupOfLists(model)).get("#0/0")!;

        expect(xAtMorphKeepsAListSNodeOneNodeWhen(first, 0)).toBe(0);
        expect(opacityAtMorphKeepsAListSNodeOneNodeWhen(first, 0)).toBe(1);
        expect(opacityAtMorphKeepsAListSNodeOneNodeWhen(first, 1)).toBe(0);
      });
    });

    test("nested arrays in group() tell apart keys from separate lists", () => {
      const model = made(() =>
        group([
          [0, 1].map((k) => shape({ key: k, geometry: circle(2), fill: "#000000" })),
          [0, 1].map((k) => shape({ key: k, geometry: circle(2), fill: "#000000" })),
        ]),
      );

      expect(keysOfKey(model)).toEqual(["0", "1", "0~1", "1~1"]);
    });
  });
});
