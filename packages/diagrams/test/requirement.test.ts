import { describe, expect, test } from "bun:test";
import { group, shape, circle, font, scene, span } from "svjeez";
import type { Child } from "svjeez";

import { SceneError, check, emitSvg } from "svjeez/render";
import type { DiagramColors } from "../src/kit.ts";
import { requirementDiagram } from "../src/requirement.ts";
import { fontFixture } from "../../../fixtures/fonts.ts";

const onlyHelper = (type: "contains" | "traces") =>
  emitSvg(
    draw(
      requirementDiagram(
        {
          nodes: { a: { stereotype: "R" }, b: { stereotype: "R" } },
          relations: [{ from: "a", to: "b", type }],
        },
        options,
      ).node,
    ),
  );

const badHelper = (relations: ReadonlyArray<object>, extra = {}) =>
  thrown(() =>
    requirementDiagram(
      // SAFETY: the test feeds deliberately wrong input.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Intentionally pass an invalid typed value to exercise the public runtime validation.
      { nodes: { a: { stereotype: "R" }, b: { stereotype: "R" } }, relations } as never,
      { ...options, ...extra },
    ),
  );

const mono = await font.load(fontFixture("JetBrainsMono"));

const colors: DiagramColors = {
  background: "#FFFFFF",
  text: "#1D1D1F",
  line: "#6E6E73",
  accent: "#0A6CFF",
};

const options = { font: mono, colors };

const draw = (child: Child) =>
  scene({ size: [1200, 900], duration: 6, title: "Requirements", loop: false }, () =>
    group([
      shape({ geometry: circle(1), at: [0, 0], anchor: "top-left", fill: "#FFFFFF" }),
      group({ at: [20, 20] }, [child]),
    ]),
  );

const errorsOf = (child: Child) =>
  check(draw(child))
    .problems.filter((f) => f.severity === "error")
    .map((f) => f.message);

const thrown = (run: () => void): SceneError => {
  try {
    run();
  } catch (error) {
    if (error instanceof SceneError) {
      return error;
    }
    throw error;
  }

  throw new Error("it did not throw");
};

const spec = {
  nodes: {
    top: {
      stereotype: "Requirement",
      fields: [
        ["ID", "1"],
        ["Text", "Orders must be payable online and the receipt must be emailed to the buyer."],
      ],
    },
    sub: { stereotype: "Functional Requirement", fields: [["ID", "1.1"]] },
    svc: { stereotype: "Element", kind: "element", fields: [["Type", "service"]] },
  },
  relations: [
    { from: "top", to: "sub", type: "contains" },
    { from: "svc", to: "sub", type: "satisfies" },
  ],
} as const;

const make = (extra = {}) => requirementDiagram(spec, { ...options, ...extra });

describe("requirementDiagram", () => {
  test("draws stereotypes, fields and relationship labels without layout problems", () => {
    const markup = emitSvg(draw(make().node));

    for (const text of ["«Requirement»", "«Element»", "Orders must be", "1.1", "«satisfies»"]) {
      expect(markup).toContain(text);
    }
    expect(errorsOf(make().node)).toEqual([]);
  });

  test("a long value wraps and makes its box taller", () => {
    const short = requirementDiagram(
      { nodes: { a: { stereotype: "R", fields: [["Text", "short"]] } } },
      options,
    );

    const long = requirementDiagram(
      { nodes: { a: { stereotype: "R", fields: [["Text", "word ".repeat(40)]] } } },
      options,
    );

    expect(long.size[1]).toBeGreaterThan(short.size[1]);
  });

  test("contains is a solid line and the other relations are dashed", () => {
    expect(onlyHelper("contains")).not.toContain("stroke-dasharray");
    expect(onlyHelper("traces")).toContain("stroke-dasharray");
  });

  test("nodes enter one beat each and relationships draw on with their later end", () => {
    const d = make({ reveal: span(0.5, 0.4) });

    expect(d.when("top")?.start).toBe(0.5);
    expect(d.when("sub")!.start).toBeGreaterThan(d.when("top")!.start);
    expect(d.when("top->sub")).toBeDefined();
    expect(make().span).toBeUndefined();
  });

  test("a self relation loops and a left-to-right layout still draws", () => {
    const d = requirementDiagram(
      {
        nodes: { a: { stereotype: "R" } },
        relations: [{ from: "a", to: "a", type: "refines" }],
      },
      { ...options, direction: "LR" },
    );

    expect(errorsOf(d.node)).toEqual([]);
  });

  test("edge() returns a route and reports a missing relation", () => {
    expect(make().edge("top", "sub").length).toBeGreaterThan(0);
    expect(thrown(() => make().edge("sub", "top")).problem).toBe(
      'requirementDiagram() has no relation from "sub" to "top".',
    );
  });

  test("reports bad input in one sentence with a fix", () => {
    expect(badHelper([{ from: "a", to: "z", type: "traces" }]).problem).toContain(
      'relation 1 names "z"',
    );
    expect(badHelper([{ from: "a", to: "b", type: "likes" }]).problem).toContain('"likes"');
    // SAFETY: the test passes a direction the types would reject.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Intentionally pass an invalid typed value to exercise the public runtime validation.
    expect(badHelper([], { direction: "UP" as "TB" }).problem).toContain(
      'direction "TB", "LR", "BT" or "RL"',
    );
  });
});
