import { describe, expect, test } from "bun:test";
import {
  arc,
  ease,
  enter,
  exit,
  group,
  rect,
  scene,
  sequence,
  series,
  shape,
  span,
  track,
} from "svjeez";
import type { Hex, SceneElement, SeriesShare, Vec } from "svjeez";
import { boxesOf, emitSvg, isLane, SceneError, valueAt } from "svjeez/render";
import type { Model } from "svjeez/render";
import { mixGeometry } from "../src/model/geometry";

const LENGTH = 4;

const made = (build: () => SceneElement, duration = 7): Model.Scene =>
  scene({ size: [400, 300], duration, title: "Share", loop: false, still: duration }, build);

const copies = (model: Model.Scene, key = "horizon"): Array<Model.ShapeNode> => {
  const out: Array<Model.ShapeNode> = [];

  const visit = (node: Model.SceneNode): void => {
    if (node.key.split("/").at(-1) === key && node.kind === "shape") {
      out.push(node);
    }

    if (node.kind === "group") {
      node.children.forEach(visit);
    }
  };

  visit(model.root);

  return out;
};

/** A shot that crossfades over `fade`, drawing a world (an arc of `radius`) in `color`. */
const shot = (
  radius: number,
  color: Hex,
  {
    start = 0,
    fade = 1,
    first = false,
    last = false,
    world,
  }: Partial<{
    start: number;
    fade: number;
    first: boolean;
    last: boolean;
    world: SceneElement;
  }> = {},
) =>
  sequence({ when: span(start, LENGTH) }, [
    group(
      {
        motion: [
          !first && enter(span(0, fade), { curve: ease.inOut }),
          !last && exit(span(LENGTH - fade, fade), { curve: ease.inOut }),
        ],
      },
      [
        shape({ geometry: rect(400, 300), fill: "#F0EEE6" }),
        world ??
          shape({
            key: "horizon",
            geometry: arc({ radius, start: -110, sweep: 40 }),
            offset: [200, 100 + radius],
            stroke: { paint: color, width: 4 },
          }),
        shape({ geometry: rect(20, 20), at: [190, 40], fill: "#141413" }),
      ],
    ),
  ]);

const film = (
  share?: string | SeriesShare,
  gap = -1,
  second: Partial<Parameters<typeof shot>[2]> = {},
) =>
  series({ gap, ...(share !== undefined && { share }) }, [
    shot(100, "#D97757", { first: true, fade: Math.max(0.5, -gap) }),
    shot(400, "#141413", { last: true, fade: Math.max(0.5, -gap), ...second }),
  ]);

const expectClose = (a: Model.Box, b: Model.Box, within = 1e-6): void => {
  for (const side of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(a[side] - b[side])).toBeLessThanOrEqual(within);
  }
};

const radiusAt = (node: Model.ShapeNode, t: number): number => {
  const geometry = valueAt(node.geometry, t, mixGeometry);

  if (geometry.kind !== "arc") {
    throw new Error(`expected an arc, got ${geometry.kind}`);
  }

  return geometry.radius;
};

describe("series({ share })", () => {
  test("both copies tween from one version to the next over the overlap, in step", () => {
    const [before, after] = copies(made(() => film("horizon")));

    for (const node of [before!, after!]) {
      expect(radiusAt(node, 2.9)).toBe(100);
      expect(radiusAt(node, 3.5)).toBeGreaterThan(100);
      expect(radiusAt(node, 3.5)).toBeLessThan(400);
      expect(radiusAt(node, 4.1)).toBe(400);
      expect(isLane(node.stroke!.color)).toBe(true);
      expect(isLane(node.at)).toBe(true);
    }

    expect(before!.geometry).toEqual(after!.geometry);
    expect(before!.stroke).toEqual(after!.stroke);
    expect(before!.key).not.toBe(after!.key);
  });

  test("a middle child's copy tweens in from the one before and out into the one after", () => {
    const model = made(
      () =>
        series({ gap: -1, share: "horizon" }, [
          shot(100, "#D97757", { first: true }),
          shot(400, "#141413"),
          shot(200, "#2B6CB0", { last: true }),
        ]),
      10,
    );

    const [, middle] = copies(model);

    expect(radiusAt(middle!, 2.9)).toBe(100);
    expect(radiusAt(middle!, 4.5)).toBe(400);
    expect(radiusAt(middle!, 6.5)).toBeLessThan(400);
    expect(radiusAt(middle!, 7.1)).toBe(200);
  });

  test("copies in parents that sit apart still tween as one: the tween runs in scene space", () => {
    const nested = group({ offset: [30, -20] }, [
      group({ scale: 1.5, rotate: 10, origin: [0, 0] }, [
        shape({
          key: "horizon",
          geometry: arc({ radius: 300, start: -110, sweep: 40 }),
          offset: [80, 320],
          stroke: { paint: "#141413", width: 4 },
        }),
      ]),
    ]);

    const model = made(() => film("horizon", -1, { world: nested }));
    const [a, b] = copies(model).map((node) => node.key);
    const alone = made(() => film(undefined, -1, { world: nested }));

    for (const t of [3, 3.25, 3.5, 3.75, 4]) {
      const boxes = boxesOf(model, t);

      expectClose(boxes[a!]!, boxes[b!]!);
    }

    // Outside the seam each copy is where its own shot draws it.
    expectClose(boxesOf(model, 2)[a!]!, boxesOf(alone, 2)[a!]!);
    expectClose(boxesOf(model, 5)[b!]!, boxesOf(alone, 5)[b!]!);
  });

  test("a copy whose parent drifts over its shot follows the drift and still meets the other copy", () => {
    const drifting = group(
      { offset: track<Vec>([6, 0]).to([-34, 15], span(0, LENGTH), { curve: ease.linear }) },
      [
        shape({
          key: "horizon",
          geometry: arc({ radius: 400, start: -110, sweep: 40 }),
          offset: [200, 500],
          stroke: { paint: "#141413", width: 4 },
        }),
      ],
    );

    const model = made(() => film("horizon", -1, { world: drifting }));
    const [a, b] = copies(model).map((node) => node.key);
    const alone = made(() => film(undefined, -1, { world: drifting }));

    for (const t of [3, 3.2, 3.5, 3.8, 4]) {
      const boxes = boxesOf(model, t);

      expectClose(boxes[a!]!, boxes[b!]!, 0.5);
    }

    for (const t of [4.5, 6]) {
      expectClose(boxesOf(model, t)[b!]!, boxesOf(alone, t)[b!]!);
    }
  });

  test("with no overlap the copies snap, unless an over gives the tween a span centered on the seam", () => {
    const [before, after] = copies(made(() => film("horizon", 0.2), 8.2));

    expect(isLane(before!.geometry)).toBe(false);
    expect(radiusAt(before!, 5)).toBe(100);
    expect(isLane(after!.geometry)).toBe(false);
    expect(radiusAt(after!, 0)).toBe(400);

    const [tweened] = copies(made(() => film({ keys: "horizon", duration: 0.6 }, 0.2), 8.2));

    expect(radiusAt(tweened!, 3.79)).toBe(100);
    expect(radiusAt(tweened!, 4.1)).toBeGreaterThan(100);
    expect(radiusAt(tweened!, 4.41)).toBe(400);
  });

  test("copies that can't be matched are refused, with a fix", () => {
    const grouped = group({ key: "horizon" });

    expect(() => made(() => film("horizon", -1, { world: grouped }))).toThrow(SceneError);
    expect(() => made(() => film("horizon", -1, { world: grouped }))).toThrow(
      /series\(\{ share: "horizon" \}\) can't tween "horizon" from child 1 into child 2/,
    );

    const dashed = shape({
      key: "horizon",
      geometry: arc({ radius: 400, start: -110, sweep: 40 }),
      stroke: { paint: "#141413", width: 4, dash: [4, 4] },
    });

    expect(() => made(() => film("horizon", -1, { world: dashed }))).toThrow(
      /stroke's cap, join, dash.*Give the stroke the same style/,
    );

    expect(() => made(() => film("ground"))).toThrow(/finds a node keyed "ground" in no child/);
  });

  test("a series without share emits what it did", () => {
    const plain = emitSvg(made(() => film()));

    const written = emitSvg(
      scene({ size: [400, 300], duration: 7, title: "Share", loop: false, still: 7 }, () => [
        shot(100, "#D97757", { first: true }),
        shot(400, "#141413", { start: LENGTH - 1, last: true }),
      ]),
    );

    expect(plain).toBe(written);
    expect(plain).not.toBe(emitSvg(made(() => film("horizon"))));
  });

  test("a shot is still culled outside its window, and no filter is added", () => {
    const out = emitSvg(made(() => film("horizon"), 7));
    const toggles = out.match(/<animateTransform\b[^>]*type="scale"[^>]*>/g) ?? [];

    // The first shot stops drawing half a second after it fades out; the second shows in the still frame, so stays.
    expect(toggles).toEqual([
      '<animateTransform attributeName="transform" type="scale" values="1;0" keyTimes="0;0.64286" calcMode="discrete" dur="7s" fill="freeze"/>',
    ]);
    expect(out).not.toContain("<filter");
  });
});
