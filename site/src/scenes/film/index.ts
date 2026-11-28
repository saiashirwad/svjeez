import { group, sequence, shape, ease, rect, scene, span, track } from "svjeez";
import type { Vec } from "svjeez";
import { closeShot, PILL } from "./close";
import { D, H, SHOTS, STAGE, W, theme } from "./kit";
import { host } from "./host";
import { basicsSlide } from "./basics";
import { filmCard } from "./card";
import { claudeSlide } from "./claude";
import { diagramSlide, pipelineSlide } from "./connect";
import { filmingSlide } from "./filming";
import { anything, facts } from "./lines";
import { montage } from "./montage";
import { openShot } from "./open";

const corner = (w: number, h: number, [x, y]: Vec): Vec => [x - w / 2, y - h / 2];
const TAG = { w: 440, h: 72 } as const;
const opened = span(1.45, 0.75);
const folded = span(SHOTS.close.start, 0.75);

/** A tight corner, the same on the tag and the stage, rather than a pill. */
const CORNER = 6;

const stageSize = track(rect(TAG.w, TAG.h, { radius: CORNER }))
  .to(rect(STAGE.w, STAGE.h, { radius: CORNER }), opened, { curve: ease.pop })
  .to(rect(PILL.w, PILL.h, { radius: CORNER }), folded, { curve: ease.pop });

const stageAt = track<Vec>(corner(TAG.w, TAG.h, [W / 2, H / 2]))
  .to([STAGE.x, STAGE.y], opened, { curve: ease.pop })
  .to(corner(PILL.w, PILL.h, [PILL.x, PILL.y]), folded, { curve: ease.pop });

export default scene(
  {
    size: [W, H],
    duration: D,
    title: "svjeez promo film: animated SVGs from TypeScript, written by coding agents",
    desc: "A film compiled into a single SVG file with no JavaScript, opening from an img tag and closing back into it, with the yellow mascot Blip hopping around it. A coding agent is asked for an animated graphic and reads the svjeez skill, writes the scene, checks it and looks at its frames. A scene file then grows an element at a time, and each element plays beside it as it lands: a circle pops in, a wave draws itself, a square springs across, a number counts up. A script films a web app line by line, a montage shows a Mermaid flowchart, a world map, an equation and a chart, the words anything you can describe are handwritten, and three facts close it: no JavaScript, one file, plays in an img tag.",
    theme,
    loop: false,
    still: D - 0.05,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      shape({
        geometry: stageSize,
        at: stageAt,
        fill: theme.background,
        stroke: { paint: theme.line, width: 1 },
        opacity: track(0)
          .to(1, span(1.3, 0.25))
          .to(0, span(4.7, 0.4))
          .to(1, span(SHOTS.close.start - 0.35, 0.3)),
      }),
      sequence({ when: SHOTS.open }, openShot()),
      sequence({ when: SHOTS.claude }, claudeSlide()),
      sequence({ when: SHOTS.basics }, basicsSlide()),
      sequence({ when: SHOTS.pipeline }, pipelineSlide()),
      sequence({ when: SHOTS.diagram }, diagramSlide()),
      sequence({ when: SHOTS.card }, filmCard()),
      sequence({ when: SHOTS.filming }, filmingSlide()),
      sequence({ when: SHOTS.montage }, montage()),
      sequence({ when: SHOTS.anything }, anything()),
      sequence({ when: SHOTS.facts }, facts()),
      sequence({ when: SHOTS.close }, closeShot()),
      host(),
    ]),
);
