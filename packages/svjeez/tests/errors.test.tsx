import { describe, expect, test } from "bun:test";
import {
  Arrow,
  Group,
  Shape,
  Stack,
  Text,
  circle,
  font,
  rect,
  ref,
  scene,
  span,
  track,
} from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { jsxDEV } from "svjeez/jsx-dev-runtime";
import { SceneError } from "svjeez/tools";
import type { Model } from "svjeez/tools";
import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("SpaceMono-Regular"));

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Errors" }, build);

const at = (line: number, column = 5) => ({
  fileName: "scene.tsx",
  lineNumber: line,
  columnNumber: column,
});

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

const textATextWithoutAFontSaysThereIsNo = (props: { readonly font?: string }) =>
  thrown(() =>
    made(() =>
      jsxDEV(
        Text,
        // SAFETY: what a scene written without types hands over: a font that is missing or not a font.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
        { size: 12, fill: "#000000", children: "hi", ...props } as never,
        undefined,
        false,
        at(7),
      ),
    ),
  );

describe("SceneError", () => {
  test("names the node, where it was written, what is wrong and what to change", () => {
    const error = thrown(() =>
      made(() => jsxDEV(Shape, { key: "dot", geometry: circle(4) }, undefined, false, at(7, 3))),
    );

    expect(error.problem).toBe('<Shape> "dot" paints nothing: it has no fill and no stroke.');
    expect(error.fix).toBe(
      "Give it a fill, as in fill={theme.text}, or a stroke, as in stroke={{ color: theme.text }}.",
    );
    expect(error.node).toBe('<Shape> "dot"');
    expect(error.source).toEqual({ file: "scene.tsx", line: 7, column: 3 });
    expect(error.message).toStartWith('scene.tsx:7:3: <Shape> "dot" paints nothing');
  });

  test("a scene without a title says so", () => {
    const error = thrown(() =>
      // SAFETY: the type requires title; this is the plain-JS mistake under test.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
      scene({ size: [200, 100], duration: 1 } as never, () =>
        jsxDEV(Group, {}, undefined, false, at(1)),
      ),
    );

    expect(error.problem).toBe("scene() needs a title.");
    expect(error.fix).toContain("title:");
  });

  test("a stroke dash that is not an array is a located error", () => {
    const error = thrown(() =>
      made(() =>
        jsxDEV(
          Shape,
          // SAFETY: the type says array; this is the plain-JS mistake under test.
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
          { key: "dot", geometry: circle(4), stroke: { paint: "#000000", dash: 2 as never } },
          undefined,
          false,
          at(7, 3),
        ),
      ),
    );

    expect(error.problem).toContain("not a list");
    expect(error.source).toEqual({ file: "scene.tsx", line: 7, column: 3 });
  });

  test("names a node with no key by its component and its words, never by its path", () => {
    const error = thrown(() =>
      made(() => (
        <Group>
          <Group>
            <Text font={mono} size={10}>
              Hello there
            </Text>
          </Group>
        </Group>
      )),
    );

    expect(error.problem).toBe(
      '<Text> "Hello there" draws "Hello there" with no fill, so it paints nothing.',
    );
    expect(error.message).not.toMatch(/\d\/\d/);
  });

  test("a layout error after lowering points at the child the container places", () => {
    const error = thrown(() =>
      made(() =>
        jsxDEV(
          Stack,
          {
            children: [
              jsxDEV(
                Shape,
                { key: "a", geometry: rect(4, 4), fill: "#000000", at: [5, 5] },
                undefined,
                false,
                at(9),
              ),
            ],
          },
          undefined,
          false,
          at(8),
        ),
      ),
    );

    expect(error.problem).toBe('<Shape> "a" has its own at, but the <Stack> it sits in places it.');
    expect(error.source?.line).toBe(9);
  });

  test("an arrow's parts are named after the arrow and point at it", () => {
    const model = made(() => {
      const a = ref();
      const b = ref();

      return (
        <Group>
          <Shape key="a" ref={a} geometry={rect(10, 10)} at={[10, 10]} fill="#000000" />
          <Shape key="b" ref={b} geometry={rect(10, 10)} at={[100, 10]} fill="#000000" />
          {jsxDEV(
            Arrow,
            { key: "link", from: a.right, to: b.left, stroke: { paint: "#000000" } },
            undefined,
            false,
            at(12),
          )}
        </Group>
      );
    });

    const link = model.root.children.find((node) => node.key === "link");
    const parts = link?.kind === "group" ? link.children : [];

    expect(link?.name).toBe('<Arrow> "link"');
    expect(parts.map((part) => [part.name, part.source?.line])).toEqual([
      ['the shaft of <Arrow> "link"', 12],
      ['the head of <Arrow> "link"', 12],
    ]);
  });

  test("a Text without a font says there is no default, and one with a bad font says what it takes", () => {
    const none = textATextWithoutAFontSaysThereIsNo({});

    expect(none.problem).toMatch(/has no font/);
    expect(none.fix).toMatch(/There is no default font/);
    expect(none.source?.line).toBe(7);
    expect(textATextWithoutAFontSaysThereIsNo({ font: "Inter" }).problem).toMatch(
      /takes a font made by .* got Inter/,
    );
  });

  test("a component that refuses its props is named, at its call", () => {
    const error = thrown(() =>
      made(() =>
        jsxDEV(
          Arrow,
          // SAFETY: what a scene written without types hands over.
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
          { from: [0, 0], to: [10, 0], stroke: undefined as never },
          undefined,
          false,
          at(4),
        ),
      ),
    );

    expect(error.node).toBe("<Arrow>");
    expect(error.source?.line).toBe(4);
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

        return <Shape geometry={circle(4)} at={dot} fill="#FF0000" />;
      }),
    );

    expect(error.problem).toBe(
      "Two steps move this track at once: one from 0s to 1s, and another at 0.5s, before the first ends.",
    );
    expect(error.fix).toBe(
      "Start the later step at 1s or later: the first step's span.next(duration) starts where it ends.",
    );
  });

  test("two steps that overlap say when the second may start", () => {
    const error = thrown(() =>
      made(() => {
        const dot = track<Vec>([10, 30]).to([60, 30], span(0, 2)).to([70, 30], span(1, 2));

        return <Shape geometry={circle(4)} at={dot} fill="#FF0000" />;
      }),
    );

    expect(error.problem).toBe(
      "Two steps move this track at once: one from 0s to 2s, and another from 1s to 3s, before the first ends.",
    );
    expect(error.fix).toStartWith("Start the later step at 2s or later");
  });

  test("a point with a track inside it is refused at its node, with the whole-point track to write", () => {
    const error = thrown(() =>
      made(() => (
        <Shape
          key="dot"
          geometry={circle(4)}
          // @ts-expect-error a point is one track, not a track per axis
          offset={[0, track(0).to(-55, span(1, 1))]}
          fill="#FF0000"
        />
      )),
    );

    expect(error.problem).toBe(
      'offset on <Shape> "dot" is a point with a track inside it, but a track moves the whole point.',
    );
    expect(error.fix).toContain("track([0, 0]).to([0, -55]");
  });

  test("a loop shorter than a late motion says the period counts from 0s", () => {
    const error = thrown(() =>
      made(() => {
        const wobble = track(0).to(-6, span(0.4, 0.15)).to(0, span(0.55, 0.15)).loop(0.6);

        return <Shape geometry={circle(4)} rotate={wobble} fill="#FF0000" />;
      }),
    );

    expect(error.problem).toBe(
      "loop(0.6) is shorter than the motion, which runs until 0.7s, and it starts at 0.4s, not 0s. A loop's period counts from 0s, not from the first step.",
    );
    expect(error.fix).toStartWith("Use loop(0.7) or longer, or start the motion at 0s");
  });
});
