import { describe, expect, test } from "bun:test";
import {
  arrow,
  circle,
  font,
  group,
  rect,
  ref,
  scene,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { SceneError } from "svjeez/render";
import type { Model } from "svjeez/render";
import { startTrace, stopTrace } from "../src/svg/traced";
import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("SpaceMono-Regular"));

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Errors" }, build);

const thrown = (build: () => Model.Scene): SceneError => {
  try {
    build();
  } catch (error) {
    if (error instanceof SceneError) {
      return error;
    }
    throw error;
  }

  throw new Error("nothing was thrown");
};

const tracedThrown = (build: () => Model.Scene): SceneError => {
  startTrace({ within: import.meta.dir });

  try {
    return thrown(build);
  } finally {
    stopTrace();
  }
};

const textWithFont = (props: { readonly font?: unknown }) =>
  tracedThrown(() =>
    made(() =>
      text(
        // SAFETY: what a scene written without types hands over: a font that is missing or not a font.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
        { size: 12, fill: "#000000", ...props } as never,
        "hi",
      ),
    ),
  );

describe("SceneError", () => {
  test("names the node, where it was written, what is wrong and what to change", () => {
    const error = tracedThrown(() => made(() => shape({ key: "dot", geometry: circle(4) })));

    expect(error.problem).toBe('shape() "dot" paints nothing: it has no fill and no stroke.');
    expect(error.fix).toBe(
      "Give it a fill, as in fill={theme.text}, or a stroke, as in stroke={{ color: theme.text }}.",
    );
    expect(error.node).toBe('shape() "dot"');
    expect(error.source?.file).toContain("errors.test.ts");
    expect(error.source?.line).toBeGreaterThan(0);
    expect(error.message).toMatch(/errors\.test\.ts:\d+:\d+: shape\(\) "dot" paints nothing/);
  });

  test("a scene without a title says so", () => {
    const error = thrown(() =>
      // SAFETY: the type requires title; this is the plain-JS mistake under test.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
      scene({ size: [200, 100], duration: 1 } as never, () => group()),
    );

    expect(error.problem).toBe("scene() needs a title.");
    expect(error.fix).toContain("title:");
  });

  test("a stroke dash that is not an array is a located error", () => {
    const error = tracedThrown(() =>
      made(() =>
        shape({
          key: "dot",
          geometry: circle(4),
          // SAFETY: the type says array; this is the plain-JS mistake under test.
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
          stroke: { paint: "#000000", dash: 2 as never },
        }),
      ),
    );

    expect(error.problem).toContain("not a list");
    expect(error.source?.file).toContain("errors.test.ts");
    expect(error.source?.line).toBeGreaterThan(0);
  });

  test("names a node with no key by its component and its words, never by its path", () => {
    const error = thrown(() =>
      made(() => group([group([text({ font: mono, size: 10 }, "Hello there")])])),
    );

    expect(error.problem).toBe(
      'text() "Hello there" draws "Hello there" with no fill, so it paints nothing.',
    );
    expect(error.message).not.toMatch(/\d\/\d/);
  });

  test("a layout error after lowering points at the child the container places", () => {
    let childLine = 0;

    const error = tracedThrown(() =>
      made(() => {
        childLine = 1;
        const bad = shape({
          key: "a",
          geometry: rect(4, 4),
          fill: "#000000",
          at: [5, 5],
        });

        return stack([bad]);
      }),
    );

    expect(childLine).toBe(1);
    expect(error.problem).toBe('shape() "a" has its own at, but the stack() it sits in places it.');
    expect(error.source?.line).toBeLessThan(
      // Stack call sits after bad's creation line.
      (error.source?.line ?? 0) + 1,
    );
  });

  test("an arrow's parts are named after the arrow and point at it", () => {
    startTrace({ within: import.meta.dir });

    try {
      const model = made(() => {
        const a = ref();
        const b = ref();

        return group([
          shape({
            key: "a",
            ref: a,
            geometry: rect(10, 10),
            at: [10, 10],
            fill: "#000000",
          }),
          shape({
            key: "b",
            ref: b,
            geometry: rect(10, 10),
            at: [100, 10],
            fill: "#000000",
          }),
          arrow({ key: "link", from: a.right, to: b.left, stroke: { paint: "#000000" } }),
        ]);
      });

      const link = model.root.children.find((node) => node.key === "link");
      const parts = link?.kind === "group" ? link.children : [];

      expect(link?.name).toBe('arrow() "link"');
      expect(link?.source?.file).toContain("errors.test.ts");
      expect(link?.source?.line).toBeGreaterThan(0);
      expect(parts.map((part) => [part.name, part.source?.line])).toEqual([
        ['the shaft of arrow() "link"', link?.source?.line],
        ['the head of arrow() "link"', link?.source?.line],
      ]);
    } finally {
      stopTrace();
    }
  });

  test("a font role the scene doesn't define says which it does, and a bad font says what it takes", () => {
    const role = textWithFont({ font: "Inter" });

    expect(role.problem).toMatch(
      /uses the font role "Inter", but scene\(\{ fonts \}\) defines only sans, serif, mono/,
    );
    expect(role.fix).toMatch(/fonts: "system"/);
    expect(role.source?.line).toBeGreaterThan(0);
    expect(textWithFont({ font: 7 }).problem).toMatch(
      /takes a font role of the scene or a font made by .* got 7/,
    );
  });

  test("a component that refuses its props is named, at its call", () => {
    const error = tracedThrown(() =>
      made(() =>
        arrow({
          from: [0, 0],
          to: [10, 0],
          // SAFETY: what a scene written without types hands over.
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
          stroke: undefined as never,
        }),
      ),
    );

    expect(error.node).toBe("arrow()");
    expect(error.source?.line).toBeGreaterThan(0);
  });

  test("a plain error thrown while the scene builds becomes a SceneError that keeps its cause", () => {
    const cause = new Error("width is not known yet");

    const error = thrown(() =>
      made(() => {
        throw cause;
      }),
    );

    expect(error.problem).toBe("width is not known yet");
    expect(error.cause).toBe(cause);
  });
});

describe("two steps on one track", () => {
  test("a set() inside a step names the time of both and how to fix it", () => {
    const error = thrown(() =>
      made(() => {
        const dot = track<Vec>([10, 30]).to([60, 30], span(0, 1)).set([10, 10], span(0.5));

        return shape({ geometry: circle(4), at: dot, anchor: "top-left", fill: "#FF0000" });
      }),
    );

    expect(error.problem).toBe(
      "Two steps move this track at once: one from 0s to 1s, and another at 0.5s, before the first ends.",
    );
    expect(error.fix).toBe(
      "Start the later step at 1s or later: the first step's span.end is where a step can start.",
    );
  });

  test("two steps that overlap say when the second may start", () => {
    const error = thrown(() =>
      made(() => {
        const dot = track<Vec>([10, 30]).to([60, 30], span(0, 2)).to([70, 30], span(1, 2));

        return shape({ geometry: circle(4), at: dot, anchor: "top-left", fill: "#FF0000" });
      }),
    );

    expect(error.problem).toBe(
      "Two steps move this track at once: one from 0s to 2s, and another from 1s to 3s, before the first ends.",
    );
    expect(error.fix).toStartWith("Start the later step at 2s or later");
  });

  test("a point with a track inside it is refused at its node, with the whole-point track to write", () => {
    const error = thrown(() =>
      made(() =>
        shape({
          key: "dot",
          geometry: circle(4),
          // @ts-expect-error a point is one track, not a track per axis
          at: [0, track(0).to(-55, span(1, 1))],
          fill: "#FF0000",
        }),
      ),
    );

    expect(error.problem).toBe(
      'at on shape() "dot" is a point with a track inside it, but a track moves the whole point.',
    );
    expect(error.fix).toContain("track([0, 0]).to([0, -55]");
  });

  test("a loop shorter than a late motion says the period counts from 0s", () => {
    const error = thrown(() =>
      made(() => {
        const wobble = track(0).to(-6, span(0.4, 0.15)).to(0, span(0.55, 0.15)).loop(0.6);

        return shape({ geometry: circle(4), rotate: wobble, fill: "#FF0000" });
      }),
    );

    expect(error.problem).toBe(
      "loop(0.6) is shorter than the motion, which runs until 0.7s, and it starts at 0.4s, not 0s. A loop's period counts from 0s, not from the first step.",
    );
    expect(error.fix).toStartWith("Use loop(0.7) or longer, or start the motion at 0s");
  });
});
