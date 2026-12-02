import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { google } from "@svjeez/fonts";
import { casual, handwrite } from "@svjeez/fonts/handwriting";
import { scene, text } from "svjeez";
import { emitSvg } from "svjeez/render";

const cache = mkdtempSync(join(tmpdir(), "svjeez-fonts-consumer-"));

process.env.SVJEEZ_FONTS_CACHE = cache;

try {
  assert.ok(handwrite(await casual(), "hi", { width: 100, y: 40 }).strokes.length > 0);
  const geist = await google("Geist", { weight: 500, ligatures: false });
  const width = geist.measure("Hello", 24);

  assert.ok(width > 0);
  assert.deepEqual(readdirSync(cache), ["Geist-500-normal.ttf"]);

  const svg = emitSvg(
    scene({ size: [200, 60], duration: 1, title: "Hello" }, () =>
      text({ at: [10, 10], anchor: "top-left", font: geist, size: 24, fill: "#000000" }, "Hello"),
    ),
  );

  assert.match(svg, /@font-face/);
  console.log(`measured Hello at ${width.toFixed(1)}px and embedded ${geist.family}`);
} finally {
  rmSync(cache, { recursive: true, force: true });
}
