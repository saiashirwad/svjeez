import { mermaid } from "@svjeez/mermaid";
import { enter, exit, group, scene, span, text, track } from "svjeez";
import { heading, meadow, narrator, round, t } from "../meadow.ts";

const miss = span(0.7, 3.8);
const hit = span(5, 2.8);
const chart = mermaid(
  `flowchart LR
  edge{Cached?} -->|No| origin[Fetch file]
  origin --> send(Reply)
  edge -->|Yes| local[Read copy]
  local --> send
  classDef stop stroke-width:3px
  class edge,origin,local,send stop`,
  {
    font: round,
    textSize: 27,
    weight: 900,
    colors: {
      background: t.bubble,
      text: t.ink,
      line: t.ink,
      accent: t.sea,
      highlight: t.poppy,
      roles: { decision: t.poppy },
    },
    focus: [
      { when: miss, path: ["edge", "origin", "send"] },
      { when: hit, color: t.sea, path: ["edge", "local", "send"] },
    ],
  },
);

export const requests = group([
  meadow("sky", 8.5),
  heading("GET /map.svg"),
  group(
    { at: [300, 202], anchor: "center", scale: Math.min(555 / chart.size[0], 245 / chart.size[1]) },
    chart.node,
  ),
  narrator(
    [0.8, 5.15],
    [
      text(
        {
          anchor: "center",
          size: 23,
          weight: 900,
          fill: t.ink,
          opacity: track(1).to(0, span(4.57, 0.2)).to(1, span(8.1, 0.3)),
        },
        "First visit? Fetch and save it!",
      ),
      text(
        {
          anchor: "center",
          size: 23,
          weight: 900,
          fill: t.ink,
          motion: [enter(span(4.8, 0.2)), exit(span(7.9, 0.2))],
        },
        "It’s here! Take the shortcut.",
      ),
    ],
  ),
]);
export default scene(
  {
    title: "Cache hit or miss?",
    desc: "Follow two requests through the same Mermaid flowchart. The second skips the origin because the first saved a copy.",
    size: [600, 450],
    duration: 8.5,
    still: 3.95,
    fonts: { sans: round },
    theme: t,
  },
  () => requests,
);
