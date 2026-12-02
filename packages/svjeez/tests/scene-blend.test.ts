import { describe, expect, test } from "bun:test";
import { circle, group, morph, rect, scene, shape, span, track } from "svjeez";
import type { Anim, SceneElement } from "svjeez";
import { emitSvg, isLane } from "svjeez/render";
import type { Model } from "svjeez/render";

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Test" }, build);

const emit = (build: () => SceneElement): string => emitSvg(made(build));

const only = (model: Model.Scene): Model.SceneNode => model.root.children[0]!;

const stateMorphKeepsABlendTheStatesAgreeOnAnd = (blend: "multiply" | "normal") =>
  shape({ key: "a", fill: "#FF0000", geometry: rect(10, 10), blend });

describe("blend", () => {
  test("lowers onto the node; normal is the absence of a blend", () => {
    const model = made(() =>
      group([
        shape({ fill: "#FF0000", geometry: rect(10, 10), blend: "multiply" }),
        shape({ fill: "#FF0000", geometry: rect(10, 10), blend: "normal" }),
      ]),
    );

    expect(model.root.children.map((child) => child.blend)).toEqual(["multiply", undefined]);
  });

  test("emits mix-blend-mode on the outermost element, past opacity wrappers", () => {
    const out = emit(() =>
      group([
        shape({ fill: "#FF0000", geometry: rect(10, 10), blend: "screen" }),
        shape({
          fill: "#00FF00",
          geometry: rect(10, 10),
          blend: "difference",
          opacity: track(0).to(1, span(0, 1)),
        }),
      ]),
    );

    expect(out).toContain("mix-blend-mode:screen");
    expect(out).toMatch(/<rect[^>]*style="mix-blend-mode:difference"/);
  });

  test("a group whose children blend is isolated, so they blend only inside it", () => {
    const blending = emit(() =>
      group({ key: "card" }, [
        shape({ fill: "#FF0000", geometry: rect(10, 10) }),
        shape({ fill: "#00FF00", geometry: rect(10, 10), blend: "multiply" }),
      ]),
    );

    expect(blending).toMatch(/<g[^>]*style="isolation:isolate"/);

    const plain = emit(() =>
      group({ key: "card" }, [
        shape({ fill: "#FF0000", geometry: rect(10, 10) }),
        shape({ fill: "#00FF00", geometry: rect(10, 10) }),
      ]),
    );

    expect(plain).not.toContain("isolation");
  });

  test("a lone blending child passes its blend to its group, so it reaches what is behind", () => {
    const out = emit(() =>
      group(
        { key: "card", at: [5, 5], anchor: "top-left" },
        shape({ fill: "#FF0000", geometry: rect(10, 10), blend: "multiply" }),
      ),
    );

    expect(out).toMatch(
      /<g transform="translate\(5 5\)" style="mix-blend-mode:multiply">\s*<rect[^>]*\/>/,
    );
    expect(out).not.toContain("isolation:isolate");
  });

  test("the scene root isolates its blending children", () => {
    const top = emit(() => shape({ fill: "#FF0000", geometry: rect(10, 10), blend: "overlay" }));

    expect(top).toMatch(/<g style="isolation:isolate">/);
  });

  test("morph keeps a blend the states agree on and throws when they differ", () => {
    const model = made(() =>
      morph(
        stateMorphKeepsABlendTheStatesAgreeOnAnd("multiply"),
        stateMorphKeepsABlendTheStatesAgreeOnAnd("multiply"),
        span(1, 1),
      ),
    );

    expect(only(model).blend).toBe("multiply");

    expect(() =>
      made(() =>
        morph(
          stateMorphKeepsABlendTheStatesAgreeOnAnd("multiply"),
          stateMorphKeepsABlendTheStatesAgreeOnAnd("normal"),
          span(1, 1),
        ),
      ),
    ).toThrow("its blend differs between states");
  });
});

const dashedStrokeDashOffset = (dashOffset: Anim<number>) =>
  shape({
    key: "ring",
    geometry: circle(10),
    stroke: { paint: "#FF0000", dash: [4, 4], dashOffset },
  });

const buildATrackBecomesALaneAndACSSAnimation = () =>
  dashedStrokeDashOffset(track(0).to(8, span(0, 2)));

const stateMorphBlendsTheOffsetLikeTheWidthTreatingA = (stroke: { dashOffset?: number }) =>
  shape({ key: "a", geometry: circle(10), stroke: { paint: "#FF0000", dash: [4, 4], ...stroke } });

describe("stroke dashOffset", () => {
  test("a still offset is an attribute", () => {
    expect(emit(() => dashedStrokeDashOffset(6))).toContain('stroke-dashoffset="6"');
  });

  test("a track becomes a lane and a CSS animation of stroke-dashoffset", () => {
    const node = only(made(buildATrackBecomesALaneAndACSSAnimation));

    if (node.kind !== "shape") {
      throw new Error("expected a shape");
    }
    expect(isLane(node.stroke!.dashOffset!)).toBe(true);

    const style = emit(buildATrackBecomesALaneAndACSSAnimation).split("</style>")[0]!;

    expect(style).toContain("stroke-dashoffset:0");
    expect(style).toContain("stroke-dashoffset:8");
  });

  test("needs a dash", () => {
    expect(() =>
      made(() => shape({ geometry: circle(10), stroke: { paint: "#FF0000", dashOffset: 3 } })),
    ).toThrow("has a dashOffset but no dash to slide");
  });

  test("combines with trim, which reveals the dashes through a mask", () => {
    expect(() =>
      made(() =>
        shape({
          geometry: circle(10),
          stroke: { paint: "#FF0000", dash: [4, 4], dashOffset: 3 },
          trim: [0, 0.5],
        }),
      ),
    ).not.toThrow();
  });

  test("morph blends the offset like the width, treating a missing one as 0", () => {
    const model = made(() =>
      morph(
        stateMorphBlendsTheOffsetLikeTheWidthTreatingA({}),
        stateMorphBlendsTheOffsetLikeTheWidthTreatingA({ dashOffset: 8 }),
        span(1, 1),
      ),
    );
    const node = only(model);

    if (node.kind !== "shape") {
      throw new Error("expected a shape");
    }
    const { dashOffset } = node.stroke!;

    if (dashOffset === undefined || !isLane(dashOffset)) {
      throw new Error("expected a lane");
    }
    expect([dashOffset.keys[0].value, dashOffset.keys.at(-1)!.value]).toEqual([0, 8]);
  });

  test("morph throws when a dash differs, since the pattern doesn't animate", () => {
    expect(() =>
      made(() =>
        morph(
          shape({ key: "a", geometry: circle(10), stroke: { paint: "#FF0000", dash: [4, 4] } }),
          shape({ key: "a", geometry: circle(10), stroke: { paint: "#FF0000", dash: [2, 2] } }),
          span(1, 1),
        ),
      ),
    ).toThrow("dash");
  });
});
