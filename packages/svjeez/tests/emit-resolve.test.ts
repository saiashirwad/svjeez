import { expect, test } from "bun:test";
import { rect, scene, shape, tokens } from "svjeez";
import { emitSvg } from "svjeez/render";
import { restyle } from "svjeez/page";

const page = tokens({
  light: { ink: "#111111", bg: "#ffffff" },
  dark: { ink: "#eeeeee", bg: "#000000" },
});

const card = scene({ size: [40, 40], duration: 1, title: "Card", theme: page }, () =>
  shape({ geometry: rect(40, 40), fill: page.ink, stroke: { paint: page.bg, width: 2 } }),
);

test("a resolved token is one CSS value, not light and dark ones", () => {
  const out = emitSvg(card, { resolve: { ink: "currentColor", bg: "inherit" } });

  expect(out).toContain("--ink:currentColor");
  expect(out).toContain("--bg:inherit");
  expect(out).not.toContain("#111111");
  expect(out).not.toContain("#eeeeee");
  expect(out).toContain("var(--ink)");
});

test("a token left unresolved keeps its light and dark values", () => {
  const out = emitSvg(card, { resolve: { ink: "currentColor" } });

  expect(out).toContain("--bg:#000000");
  expect(out).toContain("--bg:#FFFFFF");
});

test("resolving a token the scene does not have is an error that names its tokens", () => {
  expect(() => emitSvg(card, { resolve: { nope: "red" } })).toThrow('"nope"');
  expect(() => emitSvg(card, { resolve: { nope: "red" } })).toThrow('"ink", "bg"');
});

test("restyle pins prefers-color-scheme to a scheme, including the theme it adds", () => {
  const dark = restyle(emitSvg(card), { scheme: "dark", theme: page });

  expect(dark).not.toMatch(/prefers-color-scheme/);
  expect(dark).toContain("@media (max-width: -1px)");
  expect(restyle(emitSvg(card), { scheme: "light" })).toContain("@media (min-width: 0)");
});
