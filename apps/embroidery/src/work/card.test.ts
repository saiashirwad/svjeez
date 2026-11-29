import { describe, expect, test } from "bun:test";
import { check, emitSvg } from "svjeez/render";
import { FinishName, paceIds, patternIds, weaveIds } from "../app/state.ts";
import { card, CARD_SIZE, stitched, stitchSeconds, swatch, thumbnail } from "./card.ts";
import type { CardLook } from "./card.ts";
import { PACES, WAYS, tonesOf } from "./materials.ts";

const look: CardLook = {
  pattern: "peafowl",
  pitch: 2.3,
  float: 15,
  finish: "none",
  weave: "khaddar",
};
const svgOf = (scene: Parameters<typeof emitSvg>[0]) => emitSvg(scene, { prefix: "t-" });

describe("card", () => {
  for (const pattern of patternIds) {
    test(`${pattern}: card and thumbnail`, () => {
      expect(svgOf(card({ ...look, pattern }))).toStartWith("<svg");
      expect(svgOf(thumbnail(pattern, "none", "khaddar"))).toStartWith("<svg");
    });
  }

  for (const finish of FinishName.literals) {
    test(`${finish} finish passes check`, () => {
      const problems = check(card({ ...look, finish })).problems;
      expect(problems.filter((p) => p.severity === "error")).toEqual([]);
    });
  }

  for (const weave of weaveIds) {
    test(`${weave} swatch`, () => {
      expect(svgOf(swatch(weave, [36, 27]))).toContain("<feTurbulence");
    });
  }

  test("silk and cloth are painted with CSS variables, so a recolour needs no new drawing", () => {
    const svg = svgOf(card(look));
    expect(svg).toContain('stroke="var(--gold-deep)"');
    expect(svg).not.toContain('stroke="#D9A243"');
    expect(svgOf(swatch("khaddar", CARD_SIZE))).toContain('fill="var(--ground)"');
  });

  for (const pace of paceIds) {
    test(`stitching at ${pace} takes about its pace`, () => {
      expect(stitchSeconds(look, pace)).toBeCloseTo(PACES[pace] + 0.1, 5);
    });
  }

  test("a stitched card masks its work until the needle has been; at rest it has no masks", () => {
    expect(svgOf(stitched(look, "quick", true))).toContain("<mask");
    expect(svgOf(stitched(look, "quick", false))).not.toContain("<mask");
    expect(
      check(stitched(look, "quick", true)).problems.filter((p) => p.severity === "error"),
    ).toEqual([]);
  });
});

describe("colours", () => {
  test("a hand-picked skein keeps its tones; a base derives them in OKLCH; sheen pulls them to the base", () => {
    const classic = Object.fromEntries(tonesOf(WAYS.classic.gold, "gold", 1));
    expect(classic["gold-deep"]).toBe("color-mix(in oklab, #D9A243, #B07A2C 100%)");
    const matte = Object.fromEntries(tonesOf(WAYS.vegdye.gold, "gold", 0.25));
    expect(matte["gold-light"]).toBe(
      "color-mix(in oklab, #B98C47, oklch(from #B98C47 calc(l + 0.07) calc(c * 1.02) h) 25%)",
    );
  });
});
