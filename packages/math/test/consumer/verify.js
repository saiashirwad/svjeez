import assert from "node:assert/strict";
import { plane, tex } from "@svjeez/math";
import { group, scene, shape } from "svjeez";
import { emitSvg } from "svjeez/render";

const graph = plane({ x: [-2, 2], y: [0, 4], size: [200, 100] });

const svg = emitSvg(
  scene({ size: [300, 200], duration: 2, title: "Consumer" }, () =>
    group([
      tex({
        size: 32,
        at: [10, 10],
        fill: "#000000",
        draw: 1,
        source: String.raw`\frac{a}{b}+\sqrt{x}`,
      }),
      shape({ geometry: graph.plot((x) => x * x), stroke: { paint: "#000000" } }),
    ]),
  ),
);

const paths = svg.match(/<path/g)?.length ?? 0;

assert.ok(paths >= 6, `expected glyph paths, got ${paths}`);

assert.doesNotMatch(svg, /<text/);

console.log(`typeset a fraction and a root into ${paths} paths`);
