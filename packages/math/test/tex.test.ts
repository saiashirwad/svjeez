import { describe, expect, test } from "bun:test";
import { align, ease, group, morph, rect, ref, shape, span, stack, track } from "svjeez";
import { SceneError, emitSvg } from "svjeez/render";
import type { Model } from "svjeez/render";
import { tex } from "../src/index.ts";
import { all, find, made } from "./helpers.ts";

const fillOf = (node: Model.SceneNode) => (node.kind === "shape" ? node.fill : undefined);

const nodeOf = (error: Error | undefined) => (error instanceof SceneError ? error.node : undefined);

const formula = String.raw`\textcolor{a}{a^2} + \cssId{cross}{2ab} + b^2`;

describe("tex()", () => {
  test("draws one keyed shape per glyph, counting repeats", () => {
    const model = made(() =>
      tex({
        key: "eq",
        size: 40,
        at: [10, 20],
        fill: "#000000",
        colors: { a: "#2F6FEB" },
        source: formula,
      }),
    );

    const root = find(model, "eq");
    const keys = all(root).map((node) => node.key.slice(root.key.length + 1));

    expect(keys).toEqual([
      "",
      "a",
      "2",
      "+",
      "cross",
      "cross/2",
      "cross/a",
      "cross/b",
      "+#2",
      "b",
      "2#2",
    ]);
  });

  test(String.raw`paints \textcolor names from colors and the rest with fill`, () => {
    const model = made(() =>
      tex({ key: "eq", size: 40, fill: "#000000", colors: { a: "#2F6FEB" }, source: formula }),
    );

    const fill = (key: string) => JSON.stringify(fillOf(find(model, key)));

    expect(fill("eq/a")).not.toEqual(fill("eq/b"));
    expect(fill("eq/b")).toEqual(fill("eq/+"));
  });

  test(String.raw`a hex color in \color needs no colors entry`, () => {
    const model = made(() =>
      tex({ key: "eq", size: 40, fill: "#000000", source: String.raw`\textcolor{#FF0000}{x}` }),
    );

    expect(fillOf(find(model, "eq/x"))).toEqual([1, 0, 0, 1]);
  });

  test("an unknown color name says what to give", () => {
    expect(() =>
      made(() => tex({ size: 40, fill: "#000000", source: String.raw`\textcolor{accent}{x}` })),
    ).toThrow("which its colors don't name. Give it colors: { accent: theme.blue }");
  });

  test("bad TeX is a SceneError naming tex() and the source", () => {
    let error: Error | undefined;

    try {
      made(() => tex({ size: 40, fill: "#000000", source: String.raw`\frac{1}` }));
    } catch (error_) {
      if (error_ instanceof Error) {
        error = error_;
      }
    }

    expect(error).toBeInstanceOf(SceneError);
    expect(String(error)).toContain("tex() can't read");
    expect(nodeOf(error)).toBe("tex()");
  });

  test("anchor places the box: center puts the middle of the formula on at", () => {
    const box = tex.measure("x+y", { size: 40, anchor: "center" });

    expect(box.x).toBeCloseTo(-box.width / 2);
    expect(box.y).toBeCloseTo(-box.height / 2);
    expect(tex.measure("x+y", { size: 40, anchor: "baseline-left" }).baseline).toBeCloseTo(0);
  });

  test("measure finds parts and names them when one is missing", () => {
    const measured = tex.measure(formula, { size: 40 });
    const cross = measured.part("cross");

    expect(cross.width).toBeGreaterThan(30);
    expect(cross.x).toBeGreaterThan(measured.x);
    expect(() => measured.part("nope")).toThrow('Its parts are "cross".');
  });

  test(String.raw`two \cssId parts with one name are refused`, () => {
    expect(() =>
      made(() =>
        tex({ size: 40, fill: "#000000", source: String.raw`\cssId{p}{a} + \cssId{p}{b}` }),
      ),
    ).toThrow('names two parts "p"');
  });

  test("a part is a ref part: anchors and align() find it", () => {
    const eq = ref();

    const model = made(() =>
      group([
        tex({
          key: "eq",
          ref: eq,
          size: 40,
          at: [20, 40],
          fill: "#000000",
          colors: { a: "#2F6FEB" },
          source: formula,
        }),
        align({ to: eq.part("cross"), place: "bottom" }, [
          shape({ key: "mark", geometry: rect(10, 4), fill: "#FF0000" }),
        ]),
      ]),
    );

    expect(find(model, "mark").box.width).toBe(10);
  });

  test("sits in a stack() like any node", () => {
    const model = made(() =>
      stack({ direction: "row", gap: 10, at: [10, 10], anchor: "top-left" }, [
        shape({ key: "left", geometry: rect(20, 20), fill: "#000000" }),
        tex({ key: "eq", size: 30, fill: "#000000", source: "x^2" }),
      ]),
    );

    expect(emitSvg(model)).toContain("<path");
  });

  test("morph() matches glyphs by key: kept glyphs move, new ones enter", () => {
    const model = made(() =>
      morph(
        tex({ size: 40, at: [10, 40], fill: "#000000", source: "(a+b)^2" }),
        tex({ size: 40, at: [10, 40], fill: "#000000", source: "a^2+2ab+b^2" }),
        span(1, 1),
      ),
    );

    expect(emitSvg(model)).toContain("@keyframes");
    expect(all(model.root).filter((node) => node.kind === "shape").length).toBeGreaterThan(8);
  });

  test("draw strokes each glyph on, then fills it", () => {
    const model = made(() =>
      tex({
        key: "eq",
        size: 40,
        fill: "#000000",
        draw: track(0).to(1, span(0.5, 1.5), { curve: ease.linear }),
        source: "x+y",
      }),
    );

    expect(find(model, "eq/writing").kind).toBe("group");
    expect(emitSvg(model)).toContain("@keyframes");
  });

  test("a plain number draw shows that much of the equation", () => {
    const part = emitSvg(
      made(() => tex({ key: "eq", size: 40, fill: "#000000", draw: 0.5, source: "x+y" })),
    );

    const all = emitSvg(
      made(() => tex({ key: "eq", size: 40, fill: "#000000", draw: 1, source: "x+y" })),
    );

    expect(part).not.toBe(all);
  });

  test("stretchy braces, roots and fractions draw", () => {
    expect(() =>
      made(() =>
        tex({
          size: 30,
          fill: "#000000",
          source: String.raw`\underbrace{x+y}_{n} = \sqrt{\frac{1}{2}} \left(\frac{a}{b}\right)`,
        }),
      ),
    ).not.toThrow();
  });

  test("empty source and a bad size say so", () => {
    expect(() => made(() => tex({ size: 30, fill: "#000000", source: " " }))).toThrow(
      "tex() holds no TeX source.",
    );
    expect(() => made(() => tex({ size: 0, fill: "#000000", source: "x" }))).toThrow(
      "needs a size above 0",
    );
  });
});
