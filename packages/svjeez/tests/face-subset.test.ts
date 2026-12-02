import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { font, group, run, scene, text } from "svjeez";
import type { SceneElement } from "svjeez";
import { renderFrames } from "svjeez/frames";
import { check, emitSvg } from "svjeez/render";
import { required, sfnt, u16 } from "../src/font/sfnt";
import { typesetter } from "../src/font/shape";
import { subsetWithReason } from "../src/font/subset";
import { fontFixture } from "../../../fixtures/fonts";

const regular = await font.load(fontFixture("SpaceMono-Regular"));
const bold = await font.load(fontFixture("SpaceMono-Bold"));
const family = font.family(regular, bold);
const sans = await font.load(fontFixture("ABeeZee-Regular"));
const sansItalic = await font.load(fontFixture("ABeeZee-Italic"));
const slanted = font.family(sans, sansItalic);

const emit = (build: () => SceneElement) =>
  emitSvg(scene({ size: [200, 100], duration: 1, title: "Faces" }, build));

const embeds = (out: string) =>
  new Map(
    [
      ...out.matchAll(
        /url\(data:font\/ttf;base64,([^)]+)\)[^}]*font-weight:(\d+);font-style:(\w+)/g,
      ),
    ].map((m) => [`${m[2]} ${m[3]}`, font(Buffer.from(m[1]!, "base64"))]),
  );

describe("per-face subsetting", () => {
  test("each weight embeds only the glyphs drawn in it", () => {
    const cut = embeds(
      emit(() =>
        group([
          text({ font: family, weight: 400, size: 10, fill: "#000000" }, "abc"),
          text({ font: family, weight: 700, size: 10, fill: "#000000" }, "XYZ"),
        ]),
      ),
    );

    expect(cut.get("400 normal")!.has("a") && cut.get("400 normal")!.has("c")).toBe(true);
    expect(cut.get("400 normal")!.has("X")).toBe(false);
    expect(cut.get("700 normal")!.has("X") && cut.get("700 normal")!.has("Z")).toBe(true);
    expect(cut.get("700 normal")!.has("a")).toBe(false);
  });

  test("a run takes its face from the text around it, and a nearer weight wins", () => {
    const cut = embeds(
      emit(() =>
        text({ font: family, weight: 700, size: 10, fill: "#000000" }, [
          "XYZ",
          run({ weight: 400 }, "abc"),
        ]),
      ),
    );

    expect(cut.get("700 normal")!.has("X")).toBe(true);
    expect(cut.get("700 normal")!.has("a")).toBe(false);
    expect(cut.get("400 normal")!.has("a")).toBe(true);
    expect(cut.get("400 normal")!.has("X")).toBe(false);
  });

  test("texts that inherit their face from the root still cut by the face they draw in", () => {
    const out = emit(() =>
      group([
        text({ font: family, weight: 700, size: 10, fill: "#000000" }, "XY"),
        text({ font: family, weight: 700, size: 10, fill: "#000000" }, "Z"),
        text({ font: family, size: 10, fill: "#000000" }, "abc"),
      ]),
    );

    const cut = embeds(out);

    expect(out).toMatch(/<svg[^>]*font-family="'Space Mono'"/);
    expect(cut.get("700 normal")!.has("Z")).toBe(true);
    expect(cut.get("700 normal")!.has("a")).toBe(false);
    expect(cut.get("400 normal")!.has("a")).toBe(true);
    expect(cut.get("400 normal")!.has("X")).toBe(false);
  });

  test("an italic run goes only to the italic face", () => {
    const cut = embeds(
      emit(() =>
        text({ font: slanted, size: 10, fill: "#000000" }, ["up ", run({ italic: true }, "slant")]),
      ),
    );

    expect(cut.get("400 italic")!.has("s") && cut.get("400 italic")!.has("t")).toBe(true);
    expect(cut.get("400 italic")!.has("u")).toBe(false);
    expect(cut.get("400 normal")!.has("u")).toBe(true);
    expect(cut.get("400 normal")!.has("s")).toBe(false);
  });

  test("each family's face holds only its own family's text", () => {
    const faces = [
      ...emit(() =>
        group([
          text({ font: family, size: 10, fill: "#000000" }, "abc"),
          text({ font: sans, size: 10, fill: "#000000" }, "XYZ"),
        ]),
      ).matchAll(/url\(data:font\/ttf;base64,([^)]+)\)/g),
    ].map((m) => font(Buffer.from(m[1]!, "base64")));

    expect(faces.length).toBe(2);

    for (const face of faces) {
      const mine = face.family === "Space Mono" ? "a" : "X";
      const theirs = face.family === "Space Mono" ? "X" : "a";
      expect(face.has(mine)).toBe(true);
      expect(face.has(theirs)).toBe(false);
    }
  });
});

describe("subset: false", () => {
  for (const order of ["cut first", "whole first"]) {
    test(`a copy loaded with subset: false embeds the whole file, ${order}`, async () => {
      const bytes = await readFile(fontFixture("ABeeZee-Regular"));
      const cut = font(bytes);
      const whole = font(bytes, { subset: false });
      const [first, second] = order === "cut first" ? [cut, whole] : [whole, cut];

      const out = emit(() =>
        group([
          text({ font: first, size: 10, fill: "#000000" }, "Hi"),
          text({ font: second, size: 10, fill: "#000000" }, "Yo"),
        ]),
      );

      expect(out).toContain(whole.href!);
      expect(out.match(/@font-face/g)).toHaveLength(1);
    });
  }
});

const jetbrains = new Uint8Array(await readFile(fontFixture("JetBrainsMono")));

const cutJetbrains = (words: string, ligatures = true) => {
  const face = sfnt(jetbrains);
  const cut = subsetWithReason(jetbrains, face, typesetter(face, ligatures), [words], ligatures);
  const parsed = sfnt(cut.bytes!);

  return {
    ...cut,
    glyphs: u16(parsed, required(parsed, "maxp") + 4),
    has: (tag: string) => Buffer.from(cut.bytes!).includes(tag),
  };
};

const browser = await (async () => {
  try {
    const { chromium } = await import("playwright-core");
    await (await chromium.launch()).close();

    return true;
  } catch {
    return false;
  }
})();

const paint = async (face: ReturnType<typeof font>, words: string) =>
  Buffer.from(
    (
      await renderFrames(
        emitSvg(
          scene({ size: [400, 60], duration: 1, title: "Code" }, () =>
            text({ font: face, size: 24, fill: "#000000", at: [8, 30] }, words),
          ),
        ),
        { times: [0.5], scheme: "light" },
      )
    ).frames[0]!.png,
  );

const MARK = "a\u0301";

describe("code ligatures", () => {
  // JetBrains Mono draws "=>" as one arrow through contextual alternates (calt), not a liga lookup.

  test("a subset keeps the calt lookups and the glyphs they reach for the text drawn", () => {
    const cut = cutJetbrains("=>");

    expect(cut.has("calt")).toBe(true);
    expect(cut.glyphs).toBeGreaterThan(3);
    expect(cut.bytes!.length).toBeLessThan(jetbrains.length / 4);
    expect(cut.dropped).toBeUndefined();
  });

  test("text no contextual rule can reach carries no calt glyphs", () => {
    expect(cutJetbrains("abc").glyphs).toBe(4);
  });

  test("ligatures: false leaves contextual alternates out, one glyph per character", () => {
    const cut = cutJetbrains("=>", false);

    expect(cut.has("calt")).toBe(false);
    expect(cut.glyphs).toBe(3);
  });

  test("a mark that needs positioning is still reported as left out", () => {
    expect(cutJetbrains("a // b").dropped).toBeUndefined();
    expect(cutJetbrains(MARK).dropped).toContain("mark positioning");
  });

  test("check says, as info, when a subset leaves mark positioning out", async () => {
    const face = await font.load(fontFixture("JetBrainsMono"));

    const at = (words: string) =>
      check(
        scene({ size: [200, 100], duration: 1, title: "Marks" }, () =>
          text({ font: face, size: 20, fill: "#000000" }, words),
        ),
      ).problems.filter((problem) => problem.code === "subset-dropped");

    expect(at("a // b")).toEqual([]);
    const [found] = at(MARK);
    expect(found?.severity).toBe("info");
    expect(found?.message).toMatch(/was subset, and its mark positioning/);
  });

  test.if(browser)("the subset draws the same pixels as the whole font", async () => {
    const words = "=> // != -> === <= >= && |>";
    const whole = await paint(font(jetbrains, { subset: false }), words);

    expect(await paint(font(jetbrains), words)).toEqual(whole);
    // Without ligatures the line differs, so the comparison can tell.
    expect(await paint(font(jetbrains, { ligatures: false }), words)).not.toEqual(whole);
  });
});
