import { describe, expect, test } from "bun:test";
import { font, group, morph, rect, ref, scene, shape, span, track } from "svjeez";
import type { Bounds, SceneElement } from "svjeez";
import { SceneError, describe as describeScene, check, emitSvg } from "svjeez/render";
import { code, codeLayout, codeTokens, lines, ts } from "../src/index.ts";
import type { CodeProps } from "../src/index.ts";
import { tomorrow } from "../src/palettes.ts";
import { fontFixture } from "../../../fixtures/fonts.ts";

const mono = await font.load(fontFixture("JetBrainsMono"));

const SOURCE = "const a = 1;\n\n  return a;";

const made = (build: (canvas: Bounds) => SceneElement, duration = 3, loop = true) =>
  scene({ size: [320, 120], duration, title: "Code", loop }, build);

const snippet = (extra: Partial<CodeProps> = {}) =>
  code({ lang: ts, font: mono, size: 16, palette: tomorrow, source: SOURCE, ...extra });

const thrown = (build: () => SceneElement): SceneError => {
  try {
    made(build);
  } catch (error) {
    if (error instanceof SceneError) {
      return error;
    }
    throw error;
  }

  throw new Error("nothing was thrown");
};

describe("code()", () => {
  test("draws a text per line, keyed by line number, and skips an empty one", () => {
    const frame = describeScene(
      made(() => snippet({ key: "code", at: [10, 10], anchor: "top-left" })),
      [0],
    ).frames[0]!;

    expect(frame.nodes.map(({ key, text }) => [key, text])).toEqual([
      ["code", undefined],
      ["code/line-1", "const a = 1;"],
      ["code/line-3", "return a;"],
    ]);
  });

  test("lines sit one line height apart", () => {
    const [, one, three] = describeScene(
      made(() => snippet({ key: "code", lineHeight: 2 })),
      [0],
    ).frames[0]!.nodes;

    expect(three!.box[1] - one!.box[1]).toBe(2 * 2 * 16);
  });

  test("colors come from the palette's tokens, so the scheme switches without baked hex", () => {
    const out = emitSvg(made(() => snippet()));

    expect(out).toContain("--tomorrow-keyword:#B294BB");
    expect(out).toContain("(prefers-color-scheme:light)");
    expect(out).toContain("--tomorrow-keyword:#8959A8");
    expect(out).not.toMatch(/fill="#[0-9A-Fa-f]{6}"/);
  });

  test("keys name lines, and the code takes the node's own props", () => {
    const listing = ref();

    const frame = describeScene(
      made((canvas) =>
        group([
          snippet({
            key: "code",
            ref: listing,
            keys: ["head", "gap", "tail"],
            at: [4, 4],
            anchor: "top-left",
          }),
          shape({
            key: "marker",
            geometry: canvas.rect,
            fill: "#000000",
            at: listing.part("tail").topLeft,
            anchor: "top-left",
          }),
        ]),
      ),
      [0],
    ).frames[0]!;

    expect(frame.nodes.map(({ key }) => key)).toContain("code/tail");
    expect(frame.nodes.find(({ key }) => key.endsWith("marker"))!.box.slice(0, 2)).toEqual([
      4,
      4 + 2 * 1.5 * 16,
    ]);
  });

  test("typing reveals the lines one after another over its span, one lane per line", () => {
    const scheme = made(() => snippet({ key: "code", typing: span(0.5, 1) }));
    const { timeline } = describeScene(scheme, [0]);

    expect(timeline.map(({ key, animates }) => [key, animates.map(({ value }) => value)])).toEqual([
      ["code/line-1", ["clip"]],
      ["code/line-3", ["clip"]],
    ]);

    const [first, last] = timeline.map(({ animates }) => animates[0]!.spans[0]!);

    expect(first![0]).toBeCloseTo(0.5);
    expect(first![1]).toBeCloseTo(last![0]);
    expect(last![1]).toBeCloseTo(1.5);

    const [early, late] = describeScene(scheme, [0.4, 1.6]).frames.map(({ nodes }) =>
      nodes.filter(({ kind }) => kind === "text").map(({ box }) => box[2]),
    );

    expect(early).toEqual([0, 0]);
    expect(late![0]).toBeGreaterThan(100);
  });

  test("typing steps by character, the same in the SVG as in the model", () => {
    const out = emitSvg(made(() => snippet({ typing: span(0, 1) })));

    expect(out).toContain("steps(12)");
    expect(out).toContain("steps(11)");
  });

  test("morph pairs lines by key: a kept line moves, a changed one crossfades", () => {
    const states = [
      snippet({ key: "code", keys: ["a", "b", "c"], at: [0, 0], anchor: "top-left" }),
      snippet({
        key: "code",
        keys: ["c", "b", "a"],
        at: [0, 0],
        anchor: "top-left",
        source: "return a;\n\nconst a = 1;",
      }),
    ];

    const out = made(() => morph.between(states, [span(1, 1)]), 3);

    expect(check(out).problems.filter(({ severity }) => severity === "error")).toEqual([]);

    const texts = (t: number) =>
      describeScene(out, [t]).frames[0]!.nodes.filter(({ kind }) => kind === "text");

    const moved = (t: number) => texts(t).find(({ text }) => text === "const a = 1;")!.box[1];

    expect(moved(0)).toBe(0);
    expect(moved(1.5)).toBeGreaterThan(0);
    expect(moved(1.5)).toBeLessThan(48);
    expect(moved(2.5)).toBe(48);
    expect(texts(1.5).filter(({ text }) => text === "return a;")).toHaveLength(2);
  });

  test("a scene of code checks clean", () => {
    const found = check(
      made(() => snippet({ at: [10, 10], anchor: "top-left", typing: span(0, 1) }), 3, false),
    ).problems;

    expect(found.filter(({ severity }) => severity !== "info")).toEqual([]);
  });
});

describe("code() misuse", () => {
  test("a lang with no grammar names the line and says what to give", () => {
    // svjeez reads this global to name the file, line and column an error comes from.
    const trace = Symbol.for("svjeez.sources");
    Reflect.set(globalThis, trace, { within: import.meta.dir });

    const error = (() => {
      try {
        return thrown(() => snippet({ lang: [] }));
      } finally {
        Reflect.deleteProperty(globalThis, trace);
      }
    })();

    expect(error.node).toBe("code()");
    expect(error.source?.file).toEndWith("code.test.ts");
    expect(error.source?.line).toBeGreaterThan(0);
    expect(error.message).toContain("lang is an empty list of grammars.");
    expect(error.fix).toBe(
      "Give a grammar, such as ts from @svjeez/code, or a list that ends in one.",
    );
  });

  test("source that is not one string says how to write it", () => {
    const error = thrown(() =>
      code({
        lang: ts,
        font: mono,
        size: 16,
        palette: tomorrow,
        // @ts-expect-error source is one string, as the type says
        source: ["a", "b"],
      }),
    );

    expect(error.problem).toBe("code() needs source that is one string of source code.");
    expect(error.fix).toBe("Write the code as one string: code({ source: `const x = 1;`, ... }).");
  });

  test("a bad size, line height or tab size is refused", () => {
    expect(thrown(() => snippet({ size: 0 })).problem).toBe("code() needs a positive size, got 0.");
    expect(thrown(() => snippet({ lineHeight: -1 })).problem).toBe(
      "code() needs a positive lineHeight, got -1.",
    );
    expect(thrown(() => snippet({ tabSize: 0 })).problem).toBe("tabSize is 0.");
  });

  test("keys need one per line", () => {
    const error = thrown(() => snippet({ keys: ["a", "b"] }));

    expect(error.problem).toBe("keys names 2 lines, but the code has 3.");
    expect(error.fix).toBe("Give one key per line, empty lines included.");
  });
});

const texts = (built: ReturnType<typeof made>, t: number) =>
  describeScene(built, [t]).frames[0]!.nodes.filter(({ kind }) => kind === "text");
const keyed = (extra: Partial<CodeProps>) =>
  texts(
    made(() => snippet({ key: "code", ...extra })),
    0,
  ).map(({ key }) => key);
const keysOf = (source: string, by: CodeProps["by"]) =>
  texts(
    made(() => snippet({ key: "code", by, source })),
    0,
  ).map(({ key }) => key);

describe("code({ by: codeTokens })", () => {
  test("draws one text per token, keyed by its text and occurrence, set at its measured column", () => {
    const nodes = texts(
      made(() => snippet({ key: "code", by: codeTokens })),
      0,
    );

    expect(nodes.map(({ key }) => key)).toEqual([
      "code/const#0",
      "code/a#0",
      "code/=#0",
      "code/1#0",
      "code/;#0",
      "code/return#0",
      "code/a#1",
      "code/;#1",
    ]);

    const at = (key: string) => nodes.find((node) => node.key === key)!.box;

    expect(at("code/a#0")[0]).toBeCloseTo(mono.measure("const ", 16), 0);
    expect(at("code/return#0")[0]).toBeCloseTo(mono.measure("  ", 16), 0);
    expect(at("code/return#0")[1]).toBe(2 * 1.5 * 16);
  });

  test("by: lines is the default, and keys only name lines", () => {
    expect(keyed({ by: lines })).toEqual(keyed({}));
    expect(thrown(() => snippet({ by: codeTokens, keys: ["a", "b", "c"] })).problem).toBe(
      "keys names lines, but this code() is split another way.",
    );
  });

  test("a morph moves the tokens both sources share, and fades the rest", () => {
    const states = ["const a = 1;", "let total = a + 1;"].map((source) =>
      snippet({ key: "code", by: codeTokens, source }),
    );

    const out = made(() => morph.between(states, [span(1, 1)]), 3);

    expect(check(out).problems.filter(({ severity }) => severity === "error")).toEqual([]);

    const x = (t: number, key: string) => texts(out, t).find((node) => node.key === key)?.box[0];

    expect(x(0, "code/a#0")).toBeCloseTo(mono.measure("const ", 16), 0);
    expect(x(2.5, "code/a#0")).toBeCloseTo(mono.measure("let total = ", 16), 0);
    expect(x(1.5, "code/a#0")).toBeGreaterThan(x(0, "code/a#0")!);
    expect(x(1.5, "code/a#0")).toBeLessThan(x(2.5, "code/a#0")!);
    expect(x(0, "code/total#0")).toBeUndefined();
    expect(x(2.5, "code/const#0")).toBeUndefined();
  });

  test("codeTokens.across keys by a diff, so dropping a line keeps the next one whole", () => {
    const [before, after] = ["a = 1;\nb = 2;", "b = 2;"];

    const diffed = codeTokens.across(before, after);

    expect(keysOf(before, diffed)).toEqual(keysOf(before, codeTokens));
    expect(keysOf(after, codeTokens)).toEqual(["code/b#0", "code/=#0", "code/2#0", "code/;#0"]);
    expect(keysOf(after, diffed)).toEqual(["code/b#0", "code/=#1", "code/2#0", "code/;#1"]);
    expect(thrown(() => snippet({ by: diffed, source: "g();" })).problem).toBe(
      "This code()'s source is not one of the sources given to codeTokens.across().",
    );
  });

  test("codeTokens.across pairs a token that moved out of order with its nearest twin", () => {
    const diffed = codeTokens.across("f >>= fun key ->", "let key = f in");

    const keys = texts(
      made(() => snippet({ key: "code", by: diffed, source: "let key = f in" })),
      0,
    );

    expect(keys.map(({ key }) => key)).toEqual([
      "code/let#0",
      "code/key#0",
      "code/=#0",
      "code/f#0",
      "code/in#0",
    ]);
  });

  test("typing still types every token in order", () => {
    const { timeline } = describeScene(
      made(() => snippet({ key: "code", by: codeTokens, typing: span(0, 1) })),
      [0],
    );

    const spans = timeline
      .map(({ animates }) => animates[0]!.spans[0]!)
      .toSorted((a, b) => a[0] - b[0]);

    expect(spans).toHaveLength(8);
    expect(spans[0]![0]).toBeCloseTo(0);
    expect(spans.at(-1)![1]).toBeCloseTo(1);
    spans.slice(1).forEach((s, i) => expect(s[0]).toBeGreaterThanOrEqual(spans[i]![1] - 1e-9));
  });
});

const dimmed = (extra: Partial<CodeProps> = {}) =>
  made(() =>
    snippet({
      key: "code",
      by: codeTokens,
      part: (p) => (p.key === "return#0" ? {} : { opacity: 0.3 }),
      ...extra,
    }),
  );
describe("code({ part })", () => {
  test("styles the chosen parts only", () => {
    const nodes = describeScene(dimmed(), [0]).frames[0]!.nodes;
    const opacity = (key: string) => nodes.find((node) => node.key === `code/${key}`)!.opacity ?? 1;

    expect(opacity("return#0")).toBe(1);
    expect(opacity("const#0")).toBeCloseTo(0.3);
    expect(opacity("a#1")).toBeCloseTo(0.3);
  });

  test("can animate, and composes with typing", () => {
    const built = made(() =>
      snippet({
        key: "code",
        typing: span(0, 1),
        part: () => ({ opacity: track(1).to(0.2, span(1, 1)) }),
      }),
    );

    const [, first] = describeScene(built, [0.5, 2]).frames[1]!.nodes;

    expect(first!.opacity).toBeCloseTo(0.2);
    expect(emitSvg(built)).toContain("opacity:0.2");
  });

  test("dims without tripping the low-contrast check that the same faint palette trips", () => {
    const faint = { ...tomorrow, plain: "#EEEEEE", keyword: "#EEEEEE" } as const;

    const problems = (props: Partial<CodeProps>) =>
      check(
        made(() =>
          group([
            shape({ key: "back", geometry: rect(320, 120), fill: "#FFFFFF" }),
            snippet({ key: "code", palette: faint, ...props }),
          ]),
        ),
      ).problems.map(({ code }) => code);

    expect(problems({})).toContain("low-contrast");
    expect(problems({ part: () => ({ opacity: 0.3 }) })).not.toContain("low-contrast");
  });
});

describe("codeLayout()", () => {
  const style = { font: mono, size: 16, lineHeight: 2, at: [10, 20] as const };
  const layout = codeLayout(SOURCE, style);
  const { ascent, descent } = mono.metrics;
  const lift = ((ascent + descent) * 16 - 32) / 2;

  test("layout validates the same size and leading as code()", () => {
    for (const value of [0, -1, Number.NaN, Infinity]) {
      expect(() => codeLayout(SOURCE, { ...style, size: value })).toThrow("positive size");
      expect(() => codeLayout(SOURCE, { ...style, lineHeight: value })).toThrow("lineHeight");
    }

    expect(() => codeLayout(SOURCE, { ...style, at: [Number.NaN, 0] })).toThrow("finite point");
    expect(() => codeLayout(SOURCE, { ...style, anchor: [0, Infinity] })).toThrow("finite point");
  });

  test("points and boxes use the font's advances and code()'s line placement, lines from 1", () => {
    expect(layout.lines).toEqual(["const a = 1;", "", "  return a;"]);
    expect(layout.point(1)).toEqual([10, 20 + lift]);
    expect(layout.point(3, 2)[0]).toBeCloseTo(10 + mono.measure("  ", 16));
    expect(layout.point(3, 2)[1]).toBeCloseTo(20 + 2 * 32 + lift);

    const box = layout.box(1, 6, 7);

    expect(box.x).toBeCloseTo(10 + mono.measure("const ", 16));
    expect(box.width).toBeCloseTo(mono.measure("a", 16));
    expect(box.height).toBe(32);
    expect(box.center[1]).toBeCloseTo(20 + ((ascent + descent) * 16) / 2);
    expect(layout.box(3).width).toBeCloseTo(mono.measure("  return a;", 16));
  });

  test("anchor puts a point of the block's bounds at `at`", () => {
    const top = codeLayout(SOURCE, { ...style, at: [100, 50], anchor: [0.5, 0] });
    const width = mono.measure("const a = 1;", 16);

    expect(top.bounds.width).toBeCloseTo(width);
    expect(top.bounds.height).toBe(3 * 32);
    expect(top.origin[0]).toBeCloseTo(100 - width / 2);
    expect(top.bounds.y).toBeCloseTo(50);
    expect(top.box(1).y).toBeCloseTo(50);
    expect(top.bounds.center[0]).toBeCloseTo(100);
    expect(top.box(1).x).toBeCloseTo(top.origin[0]);

    const middle = codeLayout(SOURCE, { ...style, at: [100, 50], anchor: [1, 0.5] });

    expect(middle.bounds.x + middle.bounds.width).toBeCloseTo(100);
    expect(middle.bounds.y + middle.bounds.height / 2).toBeCloseTo(50);
    expect(layout.origin).toEqual([10, 20]);
  });

  test("find() boxes a substring, by occurrence", () => {
    expect(layout.find("a")).toEqual(layout.box(1, 6, 7));
    expect(layout.find("a", 1)).toEqual(layout.box(3, 9, 10));
    expect(layout.find("return")).toEqual(layout.box(3, 2, 8));
  });

  test("the text's box sits inside its cell where code() draws it", () => {
    const built = made(() =>
      snippet({ key: "code", at: [10, 20], anchor: "top-left", lineHeight: 2, by: codeTokens }),
    );

    const node = describeScene(built, [0]).frames[0]!.nodes.find(
      ({ key }) => key === "code/return#0",
    )!;

    const cell = layout.find("return");

    expect(node.box[0]).toBeCloseTo(cell.x, 0);
    expect(node.box[1] + node.box[3] / 2).toBeCloseTo(cell.center[1], 0);
  });

  test("a line, a column or a text it doesn't have is refused", () => {
    expect(() => layout.point(4)).toThrow("asks for line 4, but the code has lines 1 to 3.");
    expect(() => layout.box(1, 0, 40)).toThrow("asks for column 40 of line 1");
    expect(() => layout.find("b")).toThrow('looks for "b" number 0, but the code has it 0 times.');
  });
});
