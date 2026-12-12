import { mermaid } from "@svjeez/mermaid";
import { enter, exit, group, rect, scene, shape, span, text } from "svjeez";
import { geist } from "../fonts/faces.ts";
import { theme as t } from "../colors.ts";

const miss = span(0.7, 3.8);
const hit = span(5, 2.8);
const chart = mermaid(
  `flowchart LR
  edge{Cached?} -->|No| origin[Fetch origin]
  origin --> send(Reply)
  edge -->|Yes| local[Read copy]
  local --> send`,
  {
    font: geist,
    textSize: 24,
    weight: 600,
    colors: {
      background: t.background,
      text: t.text,
      line: t.border,
      accent: t.blue,
      highlight: t.orange,
      roles: { decision: t.magenta },
    },
    focus: [
      { when: miss, path: ["edge", "origin", "send"] },
      { when: hit, color: t.blue, path: ["edge", "local", "send"] },
    ],
  },
);

export const requests = group([
  text({ at: [36, 55], anchor: "left", size: 26, weight: 600, fill: t.text }, "GET /map.svg"),
  group(
    { at: [300, 219], anchor: "center", scale: Math.min(536 / chart.size[0], 245 / chart.size[1]) },
    chart.node,
  ),
  (
    [
      [miss, "First visit", "Fetch and store a copy", t.orange],
      [hit, "Next visit", "Serve the saved copy", t.blue],
    ] as const
  ).map(([when, title, caption, color]) =>
    group({ motion: [enter(span(when.start, 0.18)), exit(span(when.end - 0.18, 0.18))] }, [
      shape({ geometry: rect(5, 56, { radius: 2 }), at: [36, 357], fill: color }),
      text({ at: [55, 368], anchor: "left", size: 18, fill: t.text }, title),
      text({ at: [55, 399], anchor: "left", size: 24, weight: 600, fill: t.text }, caption),
    ]),
  ),
]);

export default scene(
  {
    title: "Cache hit or miss?",
    desc: "Follow two requests through the same Mermaid flowchart. The second skips the origin because the first saved a copy.",
    size: [600, 450],
    duration: 8.5,
    still: 3.95,
    fonts: { sans: geist },
    theme: t,
  },
  (c) => [shape({ geometry: c.rect, fill: t.background }), requests],
);
