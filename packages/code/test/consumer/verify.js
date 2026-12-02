import assert from "node:assert/strict";
import { code, highlight, ts } from "@svjeez/code";
import { gruvbox, rosePine, solarized, tomorrow } from "@svjeez/code/palettes";
import { font, group, scene } from "svjeez";
import { SceneError, emitSvg } from "svjeez/render";

assert.deepEqual(highlight("const answer = 42;", ts)[0][0], ["keyword", "const"]);

assert.throws(() => highlight("x", []), SceneError);

const face = await font.load(new URL("./fonts/ABeeZee-Regular.ttf", import.meta.url));

const out = emitSvg(
  scene({ size: [240, 60], duration: 1, title: "Code" }, () =>
    group([
      code({
        lang: ts,
        font: face,
        size: 16,
        palette: tomorrow,
        source: "const answer = 42;",
        at: [10, 10],
        anchor: "top-left",
      }),
    ]),
  ),
);

assert.match(out, /--tomorrow-keyword:#B294BB/);

assert.match(out, /prefers-color-scheme:light/);

assert.equal(new Set([gruvbox, rosePine, solarized, tomorrow]).size, 4);

console.log(`highlighted a line into ${(out.length / 1024).toFixed(1)} KB of SVG`);
