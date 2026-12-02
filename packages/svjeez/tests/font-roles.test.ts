import { describe, expect, test } from "bun:test";
import { font, group, scene, text } from "svjeez";
import type { SceneElement, SceneOptions } from "svjeez";
import { check, emitSvg } from "svjeez/render";
import { fontFixture } from "../../../fixtures/fonts";

const sans = await font.load(fontFixture("ABeeZee-Regular"));
const mono = await font.load(fontFixture("SpaceMono-Regular"));
const jetbrains = await font.load(fontFixture("JetBrainsMono"));
const black = await font.load(fontFixture("ArchivoBlack-Regular"), { subset: false });

const made = (fonts: SceneOptions["fonts"], build: () => SceneElement) =>
  scene({ size: [300, 100], duration: 1, title: "Roles", ...(fonts && { fonts }) }, build);

const faceCount = (out: string) => out.match(/@font-face/g)?.length ?? 0;

describe("fonts by role", () => {
  test("with no fonts option nothing is embedded and text sets in the system stack", () => {
    const out = emitSvg(made(undefined, () => text({ size: 14, fill: "#000000" }, "Hello there")));

    expect(faceCount(out)).toBe(0);
    expect(out).toContain("system-ui, 'Segoe UI'");
  });

  test('fonts: "system" has sans, serif and mono stacks', () => {
    const out = emitSvg(
      made("system", () =>
        group([
          text({ size: 14, fill: "#000000" }, "a"),
          text({ font: "serif", size: 14, fill: "#000000", at: [0, 20], anchor: "top-left" }, "b"),
          text({ font: "mono", size: 14, fill: "#000000", at: [0, 40], anchor: "top-left" }, "c"),
        ]),
      ),
    );

    expect(out).toContain("ui-serif, Georgia");
    expect(out).toContain("ui-monospace, 'SF Mono'");
    expect(faceCount(out)).toBe(0);
  });

  test("a text with no font sets in sans, and font names another role", () => {
    const out = emitSvg(
      made({ sans, mono }, () =>
        group([
          text({ size: 14, fill: "#000000" }, "ab"),
          text({ font: "mono", size: 9, fill: "#000000", at: [0, 30], anchor: "top-left" }, "cd"),
        ]),
      ),
    );

    expect(out).toContain("'ABeeZee'");
    expect(out).toContain("'Space Mono'");
    expect(faceCount(out)).toBe(2);
  });

  test("a font value still works where a role would", () => {
    const out = emitSvg(
      made("system", () => text({ font: mono, size: 14, fill: "#000000" }, "cd")),
    );

    expect(out).toContain("'Space Mono'");
  });

  test("a role the scene does not define is a SceneError with a fix", () => {
    expect(() =>
      made({ sans }, () => text({ font: "mono", size: 14, fill: "#000000" }, "x")),
    ).toThrow('uses the font role "mono", but scene({ fonts }) defines only sans');
    expect(() => made({ mono }, () => text({ size: 14, fill: "#000000" }, "x"))).toThrow(
      'uses the font role "sans"',
    );
  });

  test("a roles object holding something that is not a font names the role", () => {
    expect(() =>
      made(
        // SAFETY: what a scene written without types hands over: a font that was never awaited.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
        { sans: Promise.resolve(sans) as never },
        () => text({ size: 14, fill: "#000000" }, "x"),
      ),
    ).toThrow("fonts.sans that is not a font");
  });
});

describe("subsetting does not depend on ligatures", () => {
  const words = "a // b => c, POST /login";

  const sizeOf = (face: typeof jetbrains) =>
    emitSvg(made({ sans: face }, () => text({ size: 14, fill: "#000000" }, words))).length;

  test("a font with contextual lookups cuts down with ligatures on or off", async () => {
    const off = font(await Bun.file(fontFixture("JetBrainsMono")).bytes(), { ligatures: false });

    expect(sizeOf(jetbrains)).toBeLessThan(jetbrains.href!.length / 4);
    expect(sizeOf(off)).toBeLessThan(off.href!.length / 4);
  });
});

describe("a glyph the font lacks", () => {
  test("builds, draws in the font's fallback stack, and warns in check", () => {
    const model = made({ sans: mono }, () => text({ size: 14, fill: "#000000" }, "done ✓"));
    const out = emitSvg(model);

    expect(out).toContain("'Space Mono', monospace");
    const found = check(model).problems.find((problem) => problem.code === "missing-glyph");

    expect(found?.severity).toBe("warning");
    expect(found?.message).toContain("U+2713");
  });
});

describe("system fonts take any weight", () => {
  test("bold and italic on a system role set the viewer's face instead of failing", () => {
    for (const role of ["sans", "serif", "mono"]) {
      const out = emitSvg(
        made("system", () =>
          text({ font: role, size: 14, weight: 700, italic: true, fill: "#000000" }, "Bold"),
        ),
      );

      expect(out).toContain('font-weight="700" font-style="italic"');
      expect(faceCount(out)).toBe(0);
    }
  });
});

const words = () => text({ size: 14, fill: "#000000" }, "Hi");

describe("heavy embedded fonts", () => {
  test("whole fonts past 60 KB together warn with a fix", () => {
    const found = check(made({ sans: black }, words)).problems.find(
      (problem) => problem.code === "heavy-fonts",
    );

    expect(found?.severity).toBe("warning");
    expect(found?.fix).toContain('fonts: "system"');
  });

  test("subset fonts stay quiet", () => {
    expect(
      check(made({ sans }, words)).problems.some((problem) => problem.code === "heavy-fonts"),
    ).toBe(false);
  });
});
