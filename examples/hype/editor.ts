import { code, codeLayout, ts } from "@svjeez/code";
import { tomorrow } from "@svjeez/code/palettes";
import { circle, ease, group, path, rect, shape, span, text, track } from "svjeez";
import type { Paint } from "svjeez";
import { blip, GROUND, jumps, pivot } from "../blip";
import { mono, theme } from "../theme";
import { C, rise } from "./kit";

const source = `import { circle, group, path, scene, shape, span, track } from "svjeez";

const ink = "#888888", sky = "#0A6CFF";
const wave = path.parse("M50 330q45 -80 90 0t90 0t90 0");

export default scene(
  { size: [370, 440], duration: 2, title: "Launch" },
  () => [
    shape({ geometry: wave, stroke: { paint: "#E8751A", width: 4 },
      draw: track(0).to(1, span(0, 1.2)) }),
    shape({ geometry: circle(18), at: [185, 180], fill: ink }),
    group({ at: [185, 180], origin: "at",
      rotate: track(0).to(360, span(0, 2)) },
      shape({ geometry: circle(7), at: [80, 0], fill: sky })),
  ],
);`;

const style = { font: mono, size: 16.5, lineHeight: 1.75, at: [64, 170] } as const;
const layout = codeLayout(source, style);
const edits = [
  ["circle(18)", "circle(32)"],
  ["fill: ink", "fill: sky"],
  ["to(360", "to(720"],
  ["span(0, 1.2)", "span(0, 0.4)"],
] as const;
const change = (i: number) => 4.3 + i * 1.4;
export const codeDuration = change(3) + 1.6;
const versions = [source];
for (const [before, after] of edits) {
  versions.push((versions.at(-1) ?? source).replace(before, after));
}

const windows = [
  { x: 40, width: 810, name: "launch.ts" },
  { x: 870, width: 370, name: "launch.svg" },
];
const hops = jumps(edits.map((_, i) => ({ land: change(i) + 0.2, height: 50 })));
const spin = track(0)
  .to(720, span(3.1, 4), { curve: ease.linear })
  .to(1800, span(change(2), 3), { curve: ease.linear });

export const codeShot = group({ motion: rise(0) }, [
  windows.map(({ x, width, name }) =>
    group({ key: name, at: [x, 96] }, [
      shape({
        geometry: rect(width, 568, { radius: 12 }),
        fill: C.page,
        stroke: { paint: C.hairline, width: 1 },
      }),
      shape({ geometry: rect(width - 2, 1), at: [1, 39], fill: C.hairline }),
      [theme.red, theme.yellow, theme.green].map((fill, i) =>
        shape({ key: i, geometry: circle(5.5), at: [21 + i * 18, 20], fill }),
      ),
      text({ font: mono, size: 14, at: [width / 2, 25], anchor: "baseline", fill: C.soft }, name),
    ]),
  ),
  edits.map(([before], i) => {
    const box = layout.find(before);
    return shape({
      key: before,
      geometry: rect(box.width + 6, box.height + 4, { radius: 4 }),
      at: [box.x - 3, box.y - 2],
      fill: C.accent,
      opacity: track(0)
        .to(0.26, span(change(i) - 0.3, 0.2))
        .to(0, span(change(i) + 0.15, 0.45)),
    });
  }),
  versions.map((value, i) => {
    const reveal = i === 0 ? track(1) : track(0).set(1, span(change(i - 1)));
    return code({
      ...style,
      lang: ts,
      key: i,
      source: value,
      palette: tomorrow,
      typing: i === 0 ? span(0.4, 2.7) : undefined,
      opacity: i === edits.length ? reveal : reveal.set(0, span(change(i))),
    });
  }),
  group({ at: [870, 160], motion: rise(2.85) }, [
    shape({
      geometry: path.parse("M50 330q45 -80 90 0t90 0t90 0"),
      stroke: { paint: "#E8751A", width: 4 },
      draw: track(0)
        .to(1, span(3.1, 1.2))
        .set(0, span(change(3)))
        .to(1, span(change(3), 0.4)),
    }),
    shape({
      geometry: circle(18),
      at: [185, 180],
      fill: track<Paint>("#888888").to("#0A6CFF", span(change(1), 0.2)),
      scale: track(1).to(32 / 18, span(change(0), 0.35), { curve: ease.pop }),
    }),
    group(
      { at: [185, 180], origin: "at", rotate: spin },
      shape({ geometry: circle(7), at: [80, 0], fill: "#0A6CFF" }),
    ),
    text(
      { font: mono, size: 14, at: [185, 409], anchor: "baseline", fill: C.soft },
      "CSS keyframes · no runtime JS",
    ),
    pivot(
      { around: GROUND, at: [322, 504], motion: { scale: 0.36 } },
      blip({
        blinks: [4.5, 7.8],
        body: { offset: hops.body },
        stretch: hops.stretch,
        bulb: hops.bulb,
      }),
    ),
  ]),
]);
