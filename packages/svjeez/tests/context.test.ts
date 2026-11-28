import { describe, expect, test } from "bun:test";
import {
  circle,
  component,
  context,
  durationOf,
  group,
  scene,
  sequence,
  series,
  shape,
  span,
  track,
} from "svjeez";
import type { Child, SceneElement } from "svjeez";
import { isLane, SceneError } from "svjeez/render";
import type { Model } from "svjeez/render";

const Tone = context("none");

const Probe = ({ n }: { readonly n: number }): SceneElement =>
  shape({ id: `${Tone.read()}${n}`, geometry: circle(2), fill: "#000000" });

const idsOf = (node: Model.SceneNode): Array<string> => [
  ...(node.id === undefined ? [] : [node.id]),
  ...(node.kind === "group"
    ? [...(node.mask ? idsOf(node.mask) : []), ...node.children.flatMap(idsOf)]
    : []),
];

const made = (build: () => Child, duration?: number): Model.Scene =>
  scene({ size: [100, 100], title: "Context", ...(duration && { duration }) }, build);

const beat = (duration: number, key: string): SceneElement =>
  sequence({ when: span(0, duration) }, [
    shape({
      key,
      geometry: circle(2),
      fill: "#000000",
      opacity: track(0).to(1, span(0, duration)),
    }),
  ]);

const startOf = (model: Model.Scene, key: string, duration: number): number => {
  const find = (node: Model.SceneNode): Model.SceneNode | undefined =>
    node.key.endsWith(key)
      ? node
      : node.kind === "group"
        ? node.children.map(find).find(Boolean)
        : undefined;

  const value = find(model.root)!.layers.at(-1)!.opacity;

  return isLane(value) ? value.keys.find((key) => key.value === 1)!.t - duration : -1;
};

describe("context()", () => {
  test("reads the initial value outside a provider, and the nearest one inside", () => {
    expect(Tone.read()).toBe("none");

    const model = made(
      () =>
        group([
          Probe({ n: 1 }),
          Tone.provide("outer", () => [
            Probe({ n: 2 }),
            Tone.provide("inner", () => Probe({ n: 3 })),
            Probe({ n: 4 }),
          ]),
        ]),
      1,
    );

    expect(idsOf(model.root)).toEqual(["none1", "outer2", "inner3", "outer4"]);
    expect(Tone.read()).toBe("none");
  });

  test("lexical provide() wraps callbacks run inside it, including slots built by a component", () => {
    const Frame = component({
      name: "Frame",
      render: (_props, children) => group(children),
    });

    const SlotCallback = component<{ readonly build: () => SceneElement }>({
      name: "SlotCallback",
      render: ({ build }) => Tone.provide("frame", build),
    });

    const model = made(
      () =>
        Tone.provide("written", () => [
          Frame([Probe({ n: 5 })]),
          SlotCallback({ build: () => Probe({ n: 6 }) }),
        ]),
      1,
    );

    expect(idsOf(model.root)).toEqual(["written5", "frame6"]);
  });

  test("a function mask captures the lexical context and component scope where the node was created", () => {
    const Card = component({
      name: "Card",
      render: () =>
        Tone.provide("masked", () =>
          group({ mask: () => shape({ id: Tone.read(), geometry: circle(2), fill: "#000000" }) }, [
            shape({ geometry: circle(4), fill: "#000000" }),
          ]),
        ),
    });

    const model = made(
      () =>
        group([
          Tone.provide("masked", () =>
            group({ mask: () => Probe({ n: 6 }) }, [
              shape({ geometry: circle(4), fill: "#000000" }),
            ]),
          ),
          Card({ id: "card" }),
        ]),
      1,
    );

    expect(idsOf(model.root)).toEqual(["masked6", "card", "card/masked"]);
  });
});

const seriesGapPutsSecondsBetweenChildrenNegativeOverlapsThemPositive = (gap: number) =>
  made(() => series({ gap }, [beat(2, "a"), beat(3, "b"), beat(1, "c")]));

describe("series()", () => {
  test("starts each child where the one before ends, and nests", () => {
    const model = made(() => series([beat(1, "a"), series([beat(2, "b"), beat(3, "c")])]));

    expect(model.duration).toBe(6);
    expect([startOf(model, "a", 1), startOf(model, "b", 2), startOf(model, "c", 3)]).toEqual([
      0, 1, 3,
    ]);
  });

  test("gap puts seconds between children: negative overlaps them, positive leaves a pause", () => {
    const overlapped = seriesGapPutsSecondsBetweenChildrenNegativeOverlapsThemPositive(-0.5);

    expect([
      startOf(overlapped, "a", 2),
      startOf(overlapped, "b", 3),
      startOf(overlapped, "c", 1),
    ]).toEqual([0, 1.5, 4]);
    expect(overlapped.duration).toBe(5);

    const paused = seriesGapPutsSecondsBetweenChildrenNegativeOverlapsThemPositive(1);

    expect([startOf(paused, "a", 2), startOf(paused, "b", 3), startOf(paused, "c", 1)]).toEqual([
      0, 3, 7,
    ]);
    expect(paused.duration).toBe(8);
  });

  test("a gap that starts a child before the series is an error", () => {
    expect(() => made(() => series({ gap: -3 }, [beat(2, "a"), beat(3, "b")]))).toThrow(
      "series({ gap: -3 }) starts its child 2 at -1s, before the series starts.",
    );
  });

  test("a child with no length is an error that says how to give it one", () => {
    expect(() => made(() => series([shape({ geometry: circle(2), fill: "#000000" })]))).toThrow(
      "Wrap it in sequence({ when: span(0, n) }, [...])",
    );
  });
});

describe("scene duration", () => {
  test("is the length of the root when left out, and an error when the root has none", () => {
    expect(made(() => group([beat(2.5, "a")])).duration).toBe(2.5);

    const error = (() => {
      try {
        made(() => shape({ geometry: circle(2), fill: "#000000" }));
      } catch (error_) {
        return error_;
      }
    })();

    expect(error).toBeInstanceOf(SceneError);
  });
});

describe("durationOf", () => {
  test("a series with a gap is as long as its children and the gaps between them", () => {
    const seq = series({ gap: 0.5 }, [beat(2, "a"), beat(3, "b")]);

    expect(durationOf(seq)).toBe(5.5);
  });

  test("a footer that spans a series ends with it, not after", () => {
    const model = made(() => {
      const seq = series({ gap: 1 }, [beat(2, "a"), beat(3, "b")]);

      return group([
        seq,
        sequence({ when: span(0, durationOf(seq)) }, [
          shape({ key: "footer", geometry: circle(1), fill: "#000000" }),
        ]),
      ]);
    });

    expect(model.duration).toBe(6);
  });

  test("an element with no sequence() at its root has no length, and says so", () => {
    expect(() => durationOf(shape({ geometry: circle(1), fill: "#000000" }))).toThrow(
      "durationOf() has no length to give",
    );
  });
});
