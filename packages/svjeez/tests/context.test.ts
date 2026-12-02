import { describe, expect, test } from "bun:test";
import { circle, component, context, group, scene, shape } from "svjeez";
import type { Child, SceneElement } from "svjeez";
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
