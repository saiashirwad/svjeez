import { describe, expect, test } from "bun:test";
import { check, emitSvg } from "svjeez/render";
import { Option, Schema } from "effect";
import { FinishName, LookFromSearch, paceIds, patternIds, weaveIds } from "../app/state.ts";
import { card, CARD_SIZE, stitched, stitchSeconds, swatch, thumbnail } from "./card.ts";
import type { CardLook } from "./card.ts";
import { lampCSS, litAt, overheadTones } from "./lamp.ts";
import { aged, PACES, WAYS, tonesOf } from "./materials.ts";
import { BINS, binOf } from "./phulkari.ts";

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
    expect(svg).toMatch(/stroke="var\(--gold-(deep|base|light|glint)-a\d\)"/);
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

describe("the lamp", () => {
  test("floats fall into bins of direction, across and down on a bin's centre", () => {
    expect([0, 90, 180, 45, 22.4, -90].map(binOf)).toEqual([0, BINS / 2, 0, BINS / 4, 1, BINS / 2]);
  });

  test("overhead, floats across catch the light and floats down fall into shadow, as the card was lit before the lamp", () => {
    const lit = litAt(-Math.PI / 2, 1);
    expect(lit[0]).toBeCloseTo(1, 5);
    expect(lit[BINS / 2]).toBeCloseTo(0, 5);
    expect(litAt(0, 0).every((l) => l === 0.5)).toBe(true);
  });

  test("every tone has a variable for every bin, and a picture that stands alone gets them written in", () => {
    expect(lampCSS).toContain("--gold-light-a7:");
    expect(lampCSS).toContain("--green-deep-a0:");
    const tones = tonesOf(WAYS.classic.gold, "gold", 1);
    expect(overheadTones("gold", tones).map(([name]) => name)).toContain("gold-glint-a3");
  });
});

const first = Option.getOrThrow(Schema.decodeOption(LookFromSearch)(new URLSearchParams("")));

describe("age", () => {
  test("a new cloth is exactly as it was dyed; an old one is pulled toward a paler, duller colour", () => {
    expect(aged("#4A1D28", 0, 1)).toBe("#4A1D28");
    expect(aged("#4A1D28", 1, 0.5)).toContain("21.0%");
    expect(Object.fromEntries(tonesOf(WAYS.classic.gold, "gold", 1, 0))).toEqual(
      Object.fromEntries(tonesOf(WAYS.classic.gold, "gold", 1)),
    );
  });

  test("it is in the address when there is some, and left out when there is none", () => {
    const query = String(Schema.encodeSync(LookFromSearch)({ ...first, age: 0.4 }));
    expect(query).toContain("age=0.4");
    expect(String(Schema.encodeSync(LookFromSearch)(first))).not.toContain("age");
    expect(
      Option.getOrThrow(Schema.decodeOption(LookFromSearch)(new URLSearchParams(query))).age,
    ).toBe(0.4);
  });
});
