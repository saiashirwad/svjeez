import { mermaid } from "@svjeez/mermaid";
import { ease, group, rect, shape, span, text, track } from "svjeez";
import type { SceneElement } from "svjeez";
import { mono } from "../theme";
import { C, caption, rise } from "./kit";

export const pipelineDuration = 5.2;
const SOURCE = `flowchart LR
  idea([an idea]) --> claude[[Claude]]
  claude --> scene[scene.ts]
  scene --> look{looks right?}
  look -->|no| scene
  look -->|yes| svg((ship it))`;
const DIAGRAM = mermaid(SOURCE, {
  font: mono,
  textSize: 17,
  direction: "LR",
  reveal: {
    idea: span(0.35, 0.35),
    claude: span(0.95, 0.35),
    scene: span(1.55, 0.35),
    look: span(2.15, 0.35),
    svg: span(2.75, 0.35),
  },
});
if (DIAGRAM.kind !== "flowchart") {
  throw new Error("The pipeline is a flowchart.");
}
const SOURCE_LINES = SOURCE.split("\n");
const editor = group({ at: [64, 120] }, [
  shape({
    geometry: rect(560, 330, { radius: 12 }),
    fill: C.page,
    stroke: { paint: C.hairline, width: 1 },
  }),
  text({ font: mono, size: 12, at: [280, 32], anchor: "baseline", fill: C.soft }, "pipeline.mmd"),
  SOURCE_LINES.map((line, i) =>
    text(
      {
        key: `line${i}`,
        font: mono,
        size: 18,
        at: [24, 70 + i * 35],
        anchor: "top-left",
        fill: C.text,
        opacity: track(0).to(1, span(0.35 + i * 0.32, 0.02)),
      },
      line,
    ),
  ),
]);

export const pipelineShot: SceneElement = group([
  group({ motion: rise(0, 0.45, 16) }, editor),
  group(
    {
      at: [650, 240],
      scale: 0.58,
      origin: "top-left",
      opacity: track(0).to(1, span(0, 0.35), { curve: ease.out }),
    },
    DIAGRAM.node,
  ),
  caption("mermaid(source)", "Watch each line add a step to the flowchart", "@svjeez/mermaid"),
]);
