import { describe, expect, test } from "bun:test";
import {
  align,
  arc,
  arrow,
  circle,
  ease,
  font,
  group,
  line,
  morph,
  path,
  picture,
  polygon,
  rect,
  ref,
  scene,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import type { SceneElement, ShapeProps, StrokeProps, Vec } from "svjeez";
import { boxesOf, describe as described, emitSvg, hitTest, isLane } from "svjeez/render";
import type { Model } from "svjeez/render";
import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("SpaceMono-Regular"));

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Test" }, build);

const boxes = (build: () => SceneElement, at = 0): Record<string, ReadonlyArray<number>> =>
  Object.fromEntries(
    Object.entries(boxesOf(made(build), at)).map(([key, { x, y, width, height }]) => [
      key,
      [x, y, width, height].map((n) => Math.round(n * 100) / 100),
    ]),
  );

const pic = picture.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>');

describe("at places the anchor point of the box", () => {
  test("a shape's box goes top-left at at, whatever its geometry, anchor names another point, and with no at it stays where its geometry is", () => {
    const found = boxes(() =>
      group([
        shape({
          fill: "#000000",
          key: "rect",
          geometry: rect(20, 10),
          at: [10, 10],
        }),
        shape({
          fill: "#000000",
          key: "circle",
          geometry: circle(5),
          at: [10, 10],
          anchor: "top-left",
        }),
        shape({
          fill: "#000000",
          key: "centered",
          geometry: circle(5),
          at: [10, 10],
          anchor: "center",
        }),
        shape({
          fill: "#000000",
          key: "corner",
          geometry: rect(20, 10),
          at: [100, 50],
          anchor: "bottom-right",
        }),
        shape({
          fill: "#000000",
          key: "share",
          geometry: rect(20, 10),
          at: [100, 50],
          anchor: [0.5, 1],
        }),
        shape({
          fill: "#000000",
          key: "arc",
          geometry: arc({ radius: 8, sweep: 90 }),
          at: [40, 40],
          anchor: "center",
        }),
        shape({ fill: "#000000", key: "none", geometry: circle(5) }),
      ]),
    );

    expect(found.rect).toEqual([10, 10, 20, 10]);
    expect(found.circle).toEqual([10, 10, 10, 10]);
    expect(found.corner).toEqual([80, 40, 20, 10]);
    expect(found.share).toEqual([90, 40, 20, 10]);
    expect(found.arc).toEqual([32, 32, 16, 16]);
    expect(found.none).toEqual([-5, -5, 10, 10]);
  });

  test("a line, polygon or path with no at stays where its coordinates are; with one, at places its box", () => {
    const curve = path().moveTo([20, 60]).lineTo([60, 20]).lineTo([100, 60]);

    const found = boxes(() =>
      group([
        shape({ fill: "#000000", key: "kept", geometry: curve }),
        shape({ fill: "#000000", key: "placed", geometry: curve, at: [0, 0], anchor: "top-left" }),
        shape({ fill: "#000000", key: "line", geometry: line([10, 50], [90, 50]) }),
        shape({
          fill: "#000000",
          key: "moved",
          geometry: line([10, 50], [90, 50]),
          at: [0, 0],
          anchor: "left",
        }),
        shape({
          fill: "#000000",
          key: "poly",
          geometry: polygon([5, 5], [15, 5], [10, 15]),
          at: [50, 50],
          anchor: "center",
        }),
      ]),
    );

    expect(found.kept).toEqual([20, 20, 80, 40]);
    expect(found.placed).toEqual([0, 0, 80, 40]);
    expect(found.line).toEqual([10, 50, 80, 0]);
    expect(found.moved).toEqual([0, 0, 80, 0]);
    expect(found.poly).toEqual([45, 45, 10, 10]);
  });

  test("text's at places its box, from the top of its ascent; a baseline anchor names a point on its first baseline", () => {
    const { ascent } = mono.metrics;

    const model = made(() =>
      group([
        text(
          { key: "top", font: mono, size: 10, at: [10, 20], anchor: "top-left", fill: "#000000" },
          "Hi",
        ),
        text(
          {
            key: "base",
            font: mono,
            size: 10,
            at: [10, 20],
            anchor: "baseline-left",
            fill: "#000000",
          },
          "Hi",
        ),
        text(
          {
            key: "mid",
            font: mono,
            size: 10,
            width: 40,
            align: "end",
            at: [100, 20],
            anchor: "baseline",
            fill: "#000000",
          },
          "Hi",
        ),
        text(
          {
            key: "right",
            font: mono,
            size: 10,
            at: [100, 50],
            anchor: "bottom-right",
            fill: "#000000",
          },
          "Hi",
        ),
      ]),
    );

    const found = boxesOf(model);

    expect([found.top!.x, found.top!.y]).toEqual([10, 20]);
    expect(found.base!.x).toBe(10);
    expect(found.base!.y).toBeCloseTo(20 - ascent * 10);
    expect(found.mid!.x).toBeCloseTo(80);
    expect(found.mid!.width).toBe(40);
    expect(found.right!.x + found.right!.width).toBeCloseTo(100);
    expect(found.right!.y + found.right!.height).toBeCloseTo(50);
  });

  test("an image and a group are placed by their boxes; offset places a group's [0, 0] instead", () => {
    const found = boxes(() =>
      group([
        picture({ key: "image", src: pic, at: [10, 10], anchor: "center" }),
        group({ key: "group", at: [20, 30], anchor: "top-left" }, [
          shape({
            fill: "#000000",
            key: "a",
            geometry: rect(10, 10),
            at: [5, 5],
          }),
          shape({
            fill: "#000000",
            key: "b",
            geometry: rect(10, 10),
            at: [35, 15],
          }),
        ]),
        group({ key: "framed", at: [20, 30] }, [
          shape({
            fill: "#000000",
            key: "a",
            geometry: rect(10, 10),
            at: [5, 5],
          }),
          shape({
            fill: "#000000",
            key: "b",
            geometry: rect(10, 10),
            at: [35, 15],
          }),
        ]),
        group({ key: "middle", at: [100, 50], anchor: "center" }, [
          shape({
            fill: "#000000",
            key: "a",
            geometry: rect(10, 10),
            at: [5, 5],
          }),
          shape({
            fill: "#000000",
            key: "b",
            geometry: rect(10, 10),
            at: [35, 15],
          }),
        ]),
      ]),
    );

    expect(found.image).toEqual([-10, 0, 40, 20]);
    expect(found["group/a"]).toEqual([20, 30, 10, 10]);
    expect(found["group/b"]).toEqual([50, 40, 10, 10]);
    expect(found["framed/a"]).toEqual([25, 35, 10, 10]);
    expect(found["framed/b"]).toEqual([55, 45, 10, 10]);
    expect(found.middle).toEqual([80, 40, 40, 20]);
  });

  test("a layout container is placed by its box like any group, and its anchor reads the box it lays out", () => {
    const found = boxes(() =>
      stack({ key: "row", direction: "row", gap: 4, at: [100, 50], anchor: "center" }, [
        shape({ fill: "#000000", geometry: rect(10, 10) }),
        shape({ fill: "#000000", geometry: rect(10, 20) }),
      ]),
    );

    expect(found.row).toEqual([88, 40, 24, 20]);
  });

  test("a moving at moves the anchor point", () => {
    const model = made(() =>
      shape({
        fill: "#000000",
        key: "dot",
        geometry: circle(5),
        anchor: "center",
        at: track<Model.Vec>([20, 20]).to([120, 60], span(0, 2)),
      }),
    );

    const at = model.root.children[0]!.at;

    expect(isLane(at) && at.keys.slice(0, 2).map((key) => key.value)).toEqual([
      [20, 20],
      [120, 60],
    ]);

    const found = boxes(
      () =>
        shape({
          fill: "#000000",
          key: "box",
          geometry: rect(10, 10),
          at: track<Model.Vec>([20, 20]).to([120, 60], span(0, 2)),
          anchor: "center",
        }),
      2,
    );

    expect(found.box).toEqual([115, 55, 10, 10]);
  });
});

describe("curved motion keeps its curve when the anchor point is not the frame's origin", () => {
  test("a box centered on a point that goes round, and one that follows it, stay on it", () => {
    const angle = track(0).to(360, span(0, 2), { curve: ease.inOut });
    const dot = ref();

    const model = made(() =>
      group([
        shape({
          fill: "#000000",
          key: "dot",
          ref: dot,
          geometry: rect(6, 6),
          anchor: "center",
          at: angle.map((a): [number, number] => [
            100 + 40 * Math.cos((a * Math.PI) / 180),
            50 + 40 * Math.sin((a * Math.PI) / 180),
          ]),
        }),
        shape({
          fill: "#000000",
          key: "tag",
          geometry: rect(10, 4),
          anchor: "center",
          at: dot.center,
        }),
      ]),
    );

    const at = model.root.children[0]!.at;

    expect(isLane(at) && at.keys.some((key) => key.via)).toBe(true);

    for (const t of [0, 0.4, 0.9, 1.3, 2]) {
      const { dot: one, tag } = boxesOf(model, t);

      expect(Math.abs(Math.hypot(one!.x + 3 - 100, one!.y + 3 - 50) - 40)).toBeLessThan(0.1);
      expect(Math.hypot(one!.x + 3 - (tag!.x + 5), one!.y + 3 - (tag!.y + 2))).toBeLessThan(0.1);
    }
  });
});

const strokedABoxIsWhatTheShapePaints = (
  geometry: ShapeProps["geometry"],
  stroke: Omit<StrokeProps, "paint">,
) => boxes(() => shape({ key: "s", geometry, stroke: { paint: "#000000", ...stroke } })).s!;

describe("a box is what the shape paints", () => {
  test("a stroke grows the box by half its width: at places the painted corner, and with no at the shape stays put", () => {
    expect(strokedABoxIsWhatTheShapePaints(rect(20, 10), { width: 4 })).toEqual([-2, -2, 24, 14]);
    expect(
      boxes(() =>
        shape({
          key: "s",
          geometry: rect(20, 10),
          at: [10, 10],
          anchor: "top-left",
          stroke: { paint: "#000000", width: 4 },
        }),
      ).s,
    ).toEqual([10, 10, 24, 14]);
    expect(strokedABoxIsWhatTheShapePaints(circle(10), { width: 2 })).toEqual([-11, -11, 22, 22]);

    const model = made(() =>
      shape({ geometry: rect(20, 10), stroke: { paint: "#000000", width: 4 } }),
    );

    expect(model.root.children[0]!.at).toEqual([0, 0]);
  });

  test("caps: butt stops at the ends, square and round reach half the width past them", () => {
    expect(strokedABoxIsWhatTheShapePaints(line([0, 0], [100, 0]), { width: 10 })).toEqual([
      0, -5, 100, 10,
    ]);
    expect(
      strokedABoxIsWhatTheShapePaints(line([0, 0], [100, 0]), { width: 10, cap: "square" }),
    ).toEqual([-5, -5, 110, 10]);
    expect(
      strokedABoxIsWhatTheShapePaints(line([0, 0], [100, 0]), { width: 10, cap: "round" }),
    ).toEqual([-5, -5, 110, 10]);
    expect(strokedABoxIsWhatTheShapePaints(line([0, 0], [100, 100]), { width: 10 })).toEqual([
      -3.54, -3.54, 107.07, 107.07,
    ]);
  });

  test("joins: a miter reaches its tip, unless that is past the limit of 4, a bevel and a round don't", () => {
    const triangle = polygon([0, 0], [100, 0], [50, 100]);

    expect(strokedABoxIsWhatTheShapePaints(triangle, { width: 10 })[3]).toBeCloseTo(116.18, 1);
    expect(strokedABoxIsWhatTheShapePaints(triangle, { width: 10, join: "round" })).toEqual([
      -5, -5, 110, 110,
    ]);
    expect(strokedABoxIsWhatTheShapePaints(triangle, { width: 10, join: "flat" })[3]).toBeCloseTo(
      107.24,
      1,
    );

    const spike = line([0, 0], [100, 5], [0, 10]);

    expect(strokedABoxIsWhatTheShapePaints(spike, { width: 10 })[2]).toBeLessThan(101);
  });

  test("a dash or a trim puts caps anywhere along the outline", () => {
    const curve = path().moveTo([0, 0]).curveTo([30, 40], [70, 40], [100, 0]);

    expect(
      strokedABoxIsWhatTheShapePaints(curve, { width: 4, cap: "round", dash: [4, 4] }),
    ).toEqual([-2, -2, 104, 34]);
    expect(strokedABoxIsWhatTheShapePaints(curve, { width: 4 })[1]).toBeGreaterThan(-2);
  });

  test("a stack places painted boxes, so a gap of 0 never overlaps", () => {
    const found = boxes(() =>
      stack({ key: "col", gap: 0, at: [10, 10], anchor: "top-left" }, [
        shape({ key: "a", geometry: rect(20, 10), stroke: { paint: "#000000", width: 2 } }),
        shape({ key: "b", geometry: rect(20, 10), stroke: { paint: "#000000", width: 2 } }),
      ]),
    );

    expect(found["col/a"]).toEqual([10, 10, 22, 12]);
    expect(found["col/b"]).toEqual([10, 22, 22, 12]);
  });

  test("anchors on a ref are on the painted box, and so is a hit", () => {
    const card = ref();

    const model = made(() =>
      group([
        shape({
          key: "card",
          ref: card,
          geometry: rect(40, 20),
          at: [10, 10],
          anchor: "top-left",
          stroke: { paint: "#000000", width: 6 },
        }),
        shape({
          fill: "#000000",
          key: "tag",
          geometry: rect(4, 4),
          at: card.right,
          anchor: "left",
        }),
      ]),
    );

    expect(boxesOf(model).tag).toEqual({ x: 56, y: 21, width: 4, height: 4 });
    expect(hitTest(model, [11, 11])?.key).toBe("card");
  });
});

describe("tracks move the anchor point", () => {
  test("a track to a point moves the point at names there; to an anchor lands it", () => {
    const pin = ref();

    const model = made(() => {
      const [one, two] = span(0, 1).chain(1);
      const dot = track<Vec>([20, 20]).to([100, 50], one).to(pin.center, two);

      return group([
        shape({
          fill: "#000000",
          key: "pin",
          ref: pin,
          geometry: rect(20, 20),
          at: [150, 10],
        }),
        shape({ fill: "#000000", key: "dot", geometry: circle(5), at: dot, anchor: "center" }),
      ]);
    });

    const at = (t: number) => {
      const { x, y } = boxesOf(model, t).dot!;

      return [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
    };

    expect(at(1)).toEqual([95, 45]);
    expect(at(2)).toEqual([155, 15]);
  });

  test("a path drawn by its coordinates starts a track from where they put its box", () => {
    const model = made(() => {
      const mark = track<Vec>([40, 40]).to([50, 40], span(0, 1));

      return shape({
        key: "mark",
        at: mark,
        anchor: "top-left",
        geometry: path().moveTo([40, 40]).lineTo([60, 50]),
        stroke: { paint: "#000000", width: 0 },
      });
    });

    const at = (t: number) => {
      const { x, y } = boxesOf(model, t).mark!;

      return [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000];
    };

    expect(at(0)).toEqual([40, 40]);
    expect(at(1)).toEqual([50, 40]);
  });
});

describe("morph and describe follow the rule", () => {
  test("a node whose anchor changes between states moves so each state's anchor point is where it says", () => {
    const model = made(() =>
      morph(
        shape({
          fill: "#000000",
          key: "dot",
          geometry: rect(10, 10),
          at: [50, 50],
        }),
        shape({
          fill: "#000000",
          key: "dot",
          geometry: rect(20, 20),
          at: [50, 50],
          anchor: "center",
        }),
        span(0, 1),
      ),
    );

    expect(boxesOf(model, 0).dot).toEqual({ x: 50, y: 50, width: 10, height: 10 });
    expect(boxesOf(model, 1).dot).toEqual({ x: 40, y: 40, width: 20, height: 20 });
  });

  test("a group's anchor is read on its box in each state", () => {
    const model = made(() =>
      morph(
        group({ key: "g", at: [100, 50], anchor: "center" }, [
          shape({ fill: "#000000", key: "a", geometry: rect(10, 10) }),
        ]),
        group({ key: "g", at: [100, 50], anchor: "center" }, [
          shape({ fill: "#000000", key: "a", geometry: rect(10, 10) }),
          shape({
            fill: "#000000",
            key: "b",
            geometry: rect(10, 10),
            at: [30, 0],
          }),
        ]),
        span(0, 1),
      ),
    );

    expect(boxesOf(model, 0)["g/a"]).toEqual({ x: 95, y: 45, width: 10, height: 10 });
    expect(boxesOf(model, 1)["g/a"]).toEqual({ x: 80, y: 45, width: 10, height: 10 });
  });

  test("describe says where the box's top-left is, as at wrote it", () => {
    const { frames } = described(
      made(() =>
        group([
          shape({
            key: "card",
            geometry: rect(40, 20),
            at: [30, 20],
            anchor: "top-left",
            fill: "#FF0000",
            stroke: { paint: "#000000", width: 2 },
          }),
          shape({
            key: "dot",
            geometry: circle(5),
            at: [100, 50],
            anchor: "center",
            fill: "#0000FF",
          }),
        ]),
      ),
      [0],
    );

    const nodes = frames[0]!.nodes;

    expect(nodes.find((node) => node.key === "card")?.box).toEqual([30, 20, 42, 22]);
    expect(nodes.find((node) => node.key === "dot")?.box).toEqual([95, 45, 10, 10]);
  });
});

describe("the nine places", () => {
  const PLACES = [
    ["top-left", "topLeft"],
    ["top", "top"],
    ["top-right", "topRight"],
    ["left", "left"],
    ["center", "center"],
    ["right", "right"],
    ["bottom-left", "bottomLeft"],
    ["bottom", "bottom"],
    ["bottom-right", "bottomRight"],
  ] as const;

  test("each is a ref's anchor and an anchor string, naming the same point", () => {
    const card = ref();

    const found = boxes(() =>
      group([
        shape({
          key: "card",
          ref: card,
          geometry: rect(40, 20),
          at: [60, 30],
          fill: "#000000",
        }),
        ...PLACES.map(([place, property]) =>
          shape({
            key: place,
            geometry: rect(40, 20),
            at: card[property],
            anchor: place,
            fill: "#000000",
          }),
        ),
      ]),
    );

    for (const [place] of PLACES) {
      expect(found[place]).toEqual([60, 30, 40, 20]);
    }
  });

  test("a wrong place, as an anchor or on align(), is told the nine", () => {
    const nine = PLACES.map(([place]) => `"${place}"`).join(", ");

    expect(() =>
      made(() =>
        align(
          // @ts-expect-error: "middle" is not a place.
          { place: "middle" },
          [shape({ fill: "#000000", geometry: rect(10, 10) })],
        ),
      ),
    ).toThrow(`takes a place, one of ${nine}, got "middle".`);
    expect(() =>
      made(() =>
        text(
          // @ts-expect-error: "base" is not a baseline.
          { font: mono, size: 10, at: [0, 0], anchor: "base", fill: "#000000" },
          "Hi",
        ),
      ),
    ).toThrow(
      `takes a place, one of ${nine}, or on a text "baseline-left", "baseline", "baseline-center" or "baseline-right", or two fractions`,
    );
  });
});

const originsOriginIsNamedOnTheBoxAsAnchorIs = (
  build: () => SceneElement,
): Record<string, Model.Vec> =>
  Object.fromEntries(made(build).root.children.map((node) => [node.key, node.origin]));

const buildOwnFollowsAnAnimatedOffset = () =>
  group(
    {
      key: "g",
      at: track<Vec>([0, 0]).to([100, 50], span(0, 2), { curve: ease.linear }),
      scale: 2,
      origin: "own",
    },
    [shape({ key: "r", geometry: rect(20, 20), fill: "#000000" })],
  );

describe("origin is named on the box, as anchor is", () => {
  test("a place or a point from the box's top-left, the same for every kind", () => {
    const found = originsOriginIsNamedOnTheBoxAsAnchorIs(() =>
      group([
        shape({
          key: "rect",
          geometry: rect(20, 10),
          stroke: { paint: "#000000", width: 2 },
          origin: [0, 0],
        }),
        shape({
          key: "circle",
          geometry: circle(5),
          at: [50, 50],
          anchor: "top-left",
          fill: "#000000",
          origin: [0, 0],
        }),
        shape({ key: "ring", geometry: circle(5), fill: "#000000" }),
        shape({
          key: "line",
          geometry: line([10, 50], [90, 50]),
          stroke: { paint: "#000000" },
          origin: "left",
        }),
        text({ key: "text", font: mono, size: 10, fill: "#000000", origin: "bottom-right" }, "Hi"),
        picture({ key: "image", src: pic, origin: [10, 5] }),
        group({ key: "group", origin: [2, 0] }, [
          shape({ geometry: rect(10, 10), at: [5, 5], fill: "#000000" }),
        ]),
      ]),
    );

    expect(found.rect).toEqual([-1, -1]);
    expect(found.circle).toEqual([-5, -5]);
    expect(found.ring).toEqual([0, 0]);
    expect(found.line).toEqual([10, 50]);
    expect(found.image).toEqual([10, 5]);
    expect(found.group).toEqual([7, 5]);

    const t = made(() => text({ key: "text", font: mono, size: 10, fill: "#000000" }, "Hi")).root
      .children[0]!.box;

    expect(found.text).toEqual([t.width, t.height]);
  });

  test('"at" turns around the point at places: a group\'s [0, 0], or its anchor', () => {
    const found = originsOriginIsNamedOnTheBoxAsAnchorIs(() =>
      group([
        group({ key: "frame", at: [40, 40], origin: "at" }, [
          shape({ geometry: rect(30, 10), at: [10, 10], fill: "#000000" }),
        ]),
        group({ key: "anchored", at: [40, 40], anchor: "bottom-right", origin: "at" }, [
          shape({ geometry: rect(30, 10), at: [10, 10], fill: "#000000" }),
        ]),
        shape({
          key: "dot",
          geometry: circle(5),
          at: [50, 50],
          anchor: "center",
          origin: "at",
          fill: "#000000",
        }),
        shape({
          key: "path",
          geometry: line([10, 50], [90, 50]),
          stroke: { paint: "#000000" },
          origin: "at",
        }),
        stack({ key: "row", at: [20, 20], anchor: "top-left", origin: "at", gap: 4 }, [
          shape({ geometry: rect(10, 10), fill: "#000000" }),
          shape({ geometry: rect(10, 10), fill: "#000000" }),
        ]),
      ]),
    );

    expect(found.anchored).toEqual([40, 20]);
    expect(found.dot).toEqual([0, 0]);
    expect(found.path).toEqual([0, 0]);
    expect(found.row).toEqual([20, 20]);

    const turned = boxes(() =>
      group({ key: "arm", at: [100, 100], rotate: 90, origin: "at" }, [
        shape({
          key: "bar",
          geometry: rect(40, 4),
          at: [0, -2],
          fill: "#000000",
        }),
      ]),
    );

    expect(turned["arm/bar"]).toEqual([98, 100, 4, 40]);
  });

  test('"own" pivots around the node\'s own [0, 0], where its offset puts it', () => {
    const scaled = boxes(() =>
      group({ key: "g", at: [100, 100], scale: 2, origin: "own" }, [
        shape({ key: "r", geometry: rect(20, 20), fill: "#000000" }),
      ]),
    );

    expect(scaled["g/r"]).toEqual([100, 100, 40, 40]);

    const turned = boxes(() =>
      group({ key: "arm", at: [100, 100], rotate: 90, origin: "own" }, [
        shape({
          key: "bar",
          geometry: rect(40, 4),
          at: [0, -2],
          fill: "#000000",
        }),
      ]),
    );

    expect(turned["arm/bar"]).toEqual([98, 100, 4, 40]);
  });

  test('"own" follows an animated offset', () => {
    const model = made(buildOwnFollowsAnAnimatedOffset);

    for (const [t, x, y] of [
      [0, 0, 0],
      [1, 50, 25],
      [2, 100, 50],
    ] as const) {
      const box = boxesOf(model, t)["g/r"]!;

      expect([box.x, box.y, box.width, box.height]).toEqual([x, y, 40, 40]);
    }
  });

  test("{ own: [x, y] } pivots around a point in the node's own coordinates", () => {
    const found = boxes(() =>
      group({ key: "g", at: [100, 100], scale: 2, origin: { own: [5, 5] } }, [
        shape({ key: "r", geometry: rect(20, 20), fill: "#000000" }),
      ]),
    );

    expect(found["g/r"]).toEqual([95, 95, 40, 40]);
    expect(() =>
      made(() =>
        group({ key: "g", origin: { own: [Number.NaN, 0] } }, [
          shape({ geometry: rect(20, 20), fill: "#000000" }),
        ]),
      ),
    ).toThrow("needs a finite own point [x, y]");
  });

  test("a turn around the center keeps a circle where it is", () => {
    const found = boxes(() =>
      shape({
        key: "dot",
        geometry: circle(5),
        at: [20, 20],
        anchor: "top-left",
        rotate: 180,
        fill: "#000000",
      }),
    );

    expect(found.dot).toEqual([20, 20, 10, 10]);
  });

  test("a wrong origin is told what to write", () => {
    expect(() =>
      // @ts-expect-error: "middle" is not a place.
      made(() => shape({ key: "s", geometry: rect(10, 10), fill: "#000000", origin: "middle" })),
    ).toThrow(
      'origin on shape() "s" takes a place, one of "top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right", a point measured from its box\'s top-left, such as [20, 0], "own" for its own [0, 0] (where its at puts it), { own: [x, y] } in its own coordinates, { frame: [x, y] } in its parent\'s coordinates, or "at" for the point its at places, got "middle".',
    );
  });
});

describe("errors say what to write", () => {
  test("an unknown anchor, a baseline off text, and an anchor on an empty box", () => {
    expect(() =>
      made(() =>
        // @ts-expect-error: "middle" is not a place.
        shape({ fill: "#000000", key: "s", geometry: rect(10, 10), at: [0, 0], anchor: "middle" }),
      ),
    ).toThrow(
      'anchor on shape() "s" takes a place, one of "top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right", or two fractions of the box such as [0.5, 1], got "middle".',
    );
    expect(() =>
      made(() =>
        shape({
          fill: "#000000",
          key: "s",
          geometry: rect(10, 10),
          at: [0, 0],
          // @ts-expect-error: only text has a baseline.
          anchor: "baseline",
        }),
      ),
    ).toThrow(
      'anchor: "baseline" on shape() "s" names a baseline, which only a text() has. Use a place on the box, such as "bottom".',
    );
    expect(() => made(() => group({ key: "g", at: [10, 10], anchor: "center" }))).toThrow(
      'anchor on group() "g" names a point of its box, but the box is empty: it draws nothing at rest. Drop anchor and place it by at alone.',
    );
  });

  test("at follows a track, and one that goes to an anchor", () => {
    const target = ref();

    const model = made(() =>
      group([
        shape({
          key: "to",
          ref: target,
          fill: "#000000",
          geometry: rect(10, 10),
          at: [100, 40],
        }),
        shape({
          key: "dot",
          fill: "#000000",
          geometry: circle(5),
          at: track<Vec>([10, 10]).to([50, 10], span(0, 1)).to(target.center, span(2, 1)),
        }),
      ]),
    );

    expect(boxesOf(model, 0).dot).toMatchObject({ x: 5, y: 5 });
    expect(boxesOf(model, 1).dot).toMatchObject({ x: 45, y: 5 });
    expect(boxesOf(model, 3).dot).toMatchObject({ x: 100, y: 40 });
  });

  test("anchor without at pins at [0, 0], and the default anchor is the node's own [0, 0]", () => {
    const found = boxes(() =>
      group([
        shape({ key: "centered", fill: "#000000", geometry: rect(10, 10), anchor: "center" }),
        shape({ key: "own", fill: "#000000", geometry: circle(5), anchor: "origin" }),
      ]),
    );

    expect(found.centered).toEqual([-5, -5, 10, 10]);
    expect(found.own).toEqual([-5, -5, 10, 10]);
  });

  test("every anchor puts its point of the box on at", () => {
    const anchors = [
      ["origin", 100, 50],
      ["top-left", 100, 50],
      ["top", 90, 50],
      ["top-right", 80, 50],
      ["left", 100, 45],
      ["center", 90, 45],
      ["right", 80, 45],
      ["bottom-left", 100, 40],
      ["bottom", 90, 40],
      ["bottom-right", 80, 40],
    ] as const;

    const found = boxes(() =>
      group(
        anchors.map(([anchor]) =>
          shape({
            key: anchor,
            fill: "#000000",
            geometry: rect(20, 10),
            at: [100, 50],
            anchor,
          }),
        ),
      ),
    );

    for (const [anchor, x, y] of anchors) {
      expect(found[anchor]).toEqual([x, y, 20, 10]);
    }
  });

  test("a circle's origin is its center, a rect's is its top-left corner, an image's is its corner", () => {
    const found = boxes(() =>
      group([
        shape({ key: "dot", fill: "#000000", geometry: circle(5), at: [120, 44] }),
        shape({ key: "box", fill: "#000000", geometry: rect(10, 10), at: [20, 30] }),
        picture({ key: "image", src: pic, at: [7, 9] }),
      ]),
    );

    expect(found.dot).toEqual([115, 39, 10, 10]);
    expect(found.box).toEqual([20, 30, 10, 10]);
    expect(found.image).toEqual([7, 9, 40, 20]);
  });

  test("a rect's origin is its top-left corner, so the default and top-left emit the same SVG", () => {
    const at = [30, 40] as const;
    const drawn = (props: Partial<ShapeProps>) =>
      emitSvg(made(() => shape({ fill: "#000000", geometry: rect(20, 10), at, ...props })));

    expect(drawn({})).toBe(drawn({ anchor: "top-left" }));
  });

  test("a text's origin is the start of its baseline, as in SVG", () => {
    const found = boxes(() =>
      group([
        text({ key: "origin", font: mono, size: 10, fill: "#000000", at: [10, 50] }, "Hi"),
        text(
          {
            key: "baseline",
            font: mono,
            size: 10,
            fill: "#000000",
            at: [10, 50],
            anchor: "baseline-left",
          },
          "Hi",
        ),
        text(
          {
            key: "corner",
            font: mono,
            size: 10,
            fill: "#000000",
            at: [10, 50],
            anchor: "top-left",
          },
          "Hi",
        ),
      ]),
    );

    expect(found.corner![0]).toBeCloseTo(10);
    expect(found.corner![1]).toBeCloseTo(50);
    expect(found.origin![0]).toBeCloseTo(10);
    expect(found.origin![1]).toBeLessThan(50);
    expect(found.origin).toEqual(found.baseline);
  });

  test("a node's at is at [0, 0] when only the anchor is written, and a container's child takes no at", () => {
    expect(() =>
      made(() =>
        stack({ key: "col" }, [
          group({ key: "g", at: [10, 10] }, [shape({ fill: "#000000", geometry: rect(10, 10) })]),
        ]),
      ),
    ).toThrow('group() "g" has its own at, but the stack() it sits in places it. Drop its at');
    // @ts-expect-error align places itself, so it takes no at.
    expect(() => made(() => align({ at: [1, 1] }))).toThrow("align() places itself");
  });

  test("an align inside a stack is told it can't sit there, not that it has an offset", () => {
    expect(() =>
      made(() =>
        stack({ key: "col" }, [
          align({ key: "a", place: "center" }, [
            shape({ fill: "#000000", geometry: rect(10, 10) }),
          ]),
        ]),
      ),
    ).toThrow(
      'align() "a" places itself against the canvas or a ref, so it can\'t sit inside the stack()',
    );
  });

  test("an anchor on a container's child, on align and on a connector", () => {
    expect(() =>
      made(() =>
        stack({ key: "col" }, [
          shape({ fill: "#000000", key: "a", geometry: rect(10, 10), anchor: "center" }),
        ]),
      ),
    ).toThrow(
      'shape() "a" has anchor="center", but the stack() it sits in lines up its box itself.',
    );
    expect(() =>
      made(() =>
        align(
          // @ts-expect-error: align places itself.
          { anchor: "center" },
          [shape({ fill: "#000000", geometry: rect(10, 10) })],
        ),
      ),
    ).toThrow("align() places itself against its to, so it takes no anchor.");
    expect(() =>
      made(() =>
        // @ts-expect-error: a connector is placed by its ends.
        arrow({ from: [0, 0], to: [10, 10], stroke: { paint: "#000000" }, anchor: "center" }),
      ),
    ).toThrow("arrow() is placed by its from and to, so it takes no anchor.");
  });
});

const boundsRectAnchorsAtTheTopLeftUnlessAskedTo = (build: () => SceneElement) => boxes(build)["s"];

describe("rect anchors at the top-left unless asked to center", () => {
  test("top-left is the default, and center puts the origin in the middle", () => {
    expect(
      boundsRectAnchorsAtTheTopLeftUnlessAskedTo(() =>
        shape({ key: "s", geometry: rect(40, 20), fill: "#000000" }),
      ),
    ).toEqual([0, 0, 40, 20]);
    expect(
      boundsRectAnchorsAtTheTopLeftUnlessAskedTo(() =>
        shape({ key: "s", geometry: rect(40, 20, { anchor: "top-left" }), fill: "#000000" }),
      ),
    ).toEqual([0, 0, 40, 20]);
    expect(
      boundsRectAnchorsAtTheTopLeftUnlessAskedTo(() =>
        shape({
          key: "s",
          geometry: rect(40, 20, { anchor: "center", radius: 4 }),
          fill: "#000000",
        }),
      ),
    ).toEqual([-20, -10, 40, 20]);
    expect(
      boundsRectAnchorsAtTheTopLeftUnlessAskedTo(() =>
        shape({ key: "s", geometry: circle(5), fill: "#000000" }),
      ),
    ).toEqual([-5, -5, 10, 10]);
  });

  test("a wrong anchor is told what to write", () => {
    // @ts-expect-error: "middle" is not an anchor.
    expect(() => rect(10, 10, { anchor: "middle" })).toThrow(
      'rect() anchor takes "top-left" or "center", got "middle".',
    );
  });
});
