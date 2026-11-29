import { describe, expect, test } from "bun:test";
import { font, run, scene, text } from "svjeez";
import { emitSvg } from "svjeez/render";
import { fontFixture } from "../../../fixtures/fonts";

const size: [number, number] = [200, 50];

const emit = (face: ReturnType<typeof font.system>, prefix?: string) =>
  emitSvg(
    scene({ size, duration: 1, title: "F", desc: "D" }, () =>
      text({ key: "t", font: face, size: 12, fill: "#000000" }, run({ advances: [6, 6] }, "ab")),
    ),
    prefix === undefined ? {} : { prefix },
  );

describe("font families in svg", () => {
  test("a CSS generic family is emitted as a keyword, not a quoted name", () => {
    expect(emit(font.system("monospace"))).toMatch(/font-family="monospace"/);
    expect(emit(font.system("system-ui"))).not.toContain("'system-ui'");
  });

  test("a named system family stays quoted with its fallback", () => {
    expect(emit(font.system("Helvetica Neue"))).toContain("'Helvetica Neue', sans-serif");
  });

  test("a prefix leaves system families alone", () => {
    const out = emit(font.system("Helvetica Neue"), "x");

    expect(out).toContain("'Helvetica Neue'");
    expect(out).not.toContain("xHelvetica");
  });

  test("a prefix renames an embedded family", async () => {
    const sans = await font.load(fontFixture("ABeeZee-Regular"));

    expect(emit(sans, "x")).toContain("'xABeeZee'");
  });
});

describe("runs with supplied advances", () => {
  test("skip the glyph-coverage check", async () => {
    const sans = await font.load(fontFixture("ABeeZee-Regular"));

    const draw = (advances?: Array<number>) => () =>
      scene({ size, duration: 1, title: "F", desc: "D" }, () =>
        text({ key: "t", font: sans, size: 12, fill: "#000000" }, run({ advances }, "a日b")),
      );

    expect(draw([6, 12, 6])).not.toThrow();
    expect(draw()).toThrow("no glyph");
  });
});
