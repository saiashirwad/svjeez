import { ease, group, rect, scene, sequence, shape, span, timeline, track } from "svjeez";
import type { Vec } from "svjeez";
import { C, H, W } from "./kit";
import { mono, theme } from "../theme";
import { coldDuration, coldShot } from "./cold";
import { dataDuration, dataShot } from "./data";
import { codeDuration, codeShot } from "./editor";
import { factsDuration, factsShot, finaleDuration, finaleShot } from "./finale";
import { mapDuration, mapShot } from "./map";
import { pipelineDuration, pipelineShot } from "./pipeline";
import { springDuration, springShot } from "./spring";
import { termDuration, terminalShot } from "./session";
import { handDuration, handShot } from "./write";

export const t = timeline({
  cold: coldDuration,
  terminal: termDuration,
  code: codeDuration,
  map: mapDuration,
  pipeline: pipelineDuration,
  spring: springDuration,
  data: dataDuration,
  handwriting: handDuration,
  facts: factsDuration,
  finale: finaleDuration,
});

const TICKS = [
  t.terminal.start,
  t.code.start,
  t.map.start,
  t.pipeline.start,
  t.spring.start,
  t.data.start,
  t.handwriting.start,
  t.facts.start,
  t.finale.start,
];
const progress = group(
  {
    opacity: track(0)
      .to(1, span(t.terminal.start, 0.4))
      .to(0, span(t.end - 0.5, 0.5)),
  },
  [
    shape({ geometry: rect(W, 3), at: [0, H - 3], fill: C.hairline }),
    shape({
      geometry: rect(W, 3),
      at: [0, H - 3],
      fill: C.accent,
      scale: track<Vec>([0, 1]).to([1, 1], span(0, t.end), { curve: ease.linear }),
      origin: "left",
    }),
    TICKS.map((at, i) =>
      shape({
        key: `tick${i}`,
        geometry: rect(2, 6),
        at: [(at / t.end) * W - 1, H - 9],
        fill: C.muted,
      }),
    ),
  ],
);
const shots = [
  [t.cold, coldShot],
  [t.terminal, terminalShot],
  [t.code, codeShot],
  [t.map, mapShot],
  [t.pipeline, pipelineShot],
  [t.spring, springShot],
  [t.data, dataShot],
  [t.handwriting, handShot],
  [t.facts, factsShot],
  [t.finale, finaleShot],
] as const;

export default scene(
  {
    fonts: { mono },
    size: [W, H],
    timeline: t,
    title: "The svjeez intro",
    desc: "Blip follows a TypeScript edit from the terminal to a live SVG preview, then shows a world map, a Mermaid diagram, a damped spring, a chart and handwriting.",
    theme,
    still: t.finale.at(4.5),
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: C.page }),
    shots.map(([when, shot]) =>
      sequence(
        { when },
        group(
          {
            opacity: track(0)
              .set(1, span(0))
              .to(0, span(when.duration - 0.4, 0.4), { curve: ease.in }),
          },
          shot,
        ),
      ),
    ),
    progress,
  ],
);
