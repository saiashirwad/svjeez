import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { font, group, run, scene, text } from "svjeez";
import type { SceneElement } from "svjeez";
import { check, emitSvg } from "svjeez/render";
import { sfnt } from "../src/font/sfnt";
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

const ccmpLigatureLookupsOutsideLiga = async () => {
  const source = new Uint8Array(await readFile(fontFixture("ArchivoBlack-Regular")));
  const face = sfnt(source);
  const cut = subsetWithReason(source, face, typesetter(face), ["fi"]).bytes!;
  const at = Buffer.from(cut).indexOf("liga");

  expect(at).toBeGreaterThan(0);
  cut.set(
    Array.from("ccmp", (c) => c.charCodeAt(0)),
    at,
  );

  return font(cut, { family: "Ccmp" });
};

describe("ligature lookups outside liga", () => {
  // ArchivoBlack cut to "fi" keeps one f+i ligature under `liga`. Renaming the feature to `ccmp`
  // makes it a lookup the subsetter does not carry, whose coverage holds "f", like Source Serif 4's
  // ccmp covers every lowercase letter.

  test("subset when no whole ligature of the lookup occurs, even if its first glyph does", async () => {
    const face = await ccmpLigatureLookupsOutsideLiga();

    expect(face.subsetSkipReason(["if"])).toBeUndefined();
    expect(face.subsetSkipReason(["fi"])).toContain("OpenType layout lookups");
  });

  test("check says, as info, when a font embeds whole, with its size", async () => {
    const face = await ccmpLigatureLookupsOutsideLiga();

    const at = (words: string) =>
      check(
        scene({ size: [200, 100], duration: 1, title: "Whole" }, () =>
          text({ font: face, size: 20, fill: "#000000" }, words),
        ),
      ).problems.filter((problem) => problem.code === "whole-font");

    expect(at("if")).toEqual([]);
    const [found] = at("fi");
    expect(found?.severity).toBe("info");
    expect(found?.message).toMatch(/"Ccmp" 400 embeds whole, \d+ KB, because it uses OpenType/);
  });
});
