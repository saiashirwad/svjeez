import { group, sequence, shape, ease, rect, scene, span, track } from "svjeez";
import type { Vec } from "svjeez";
import { closeShot, PILL, plainShot } from "./close";
import { D, H, SHOTS, STAGE, W, theme } from "./kit";
import { host } from "./host";
import { claudeSlide } from "./claude";
import { CACHE } from "./demos";
import { composeShot } from "./compose";
import { editShot } from "./edit";
import { montage } from "./montage";
import { writeShot } from "./write";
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
    desc: `A film compiled into a single SVG file with no JavaScript, opening from an img tag and closing back into it, with the yellow mascot Blip hopping around it. A coding agent is asked to animate a cache flow, reads the svjeez skill, writes a ${CACHE.source.lines}-line TypeScript scene and checks it with no errors; the scene types in and the diagram it draws plays beside it, with its source and SVG sizes. In a bar chart scene one number changes and the bars, the highlight and the total all follow, while a badge counts one line changed in the source against many in the SVG. A card component is mapped into a grid, which then shows in light and dark, one above the other, with a still frame for reduced motion. A montage shows a Mermaid flowchart, a world map, an equation, a chart, code, a filmed React app and one pelican rig in four surfaces. It closes on plain TypeScript, no JSX, no config, and how to install svjeez.`,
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
      sequence({ when: SHOTS.scene }, writeShot()),
      sequence({ when: SHOTS.edit }, editShot()),
      sequence({ when: SHOTS.compose }, composeShot()),
      sequence({ when: SHOTS.breadth }, montage()),
      sequence({ when: SHOTS.plain }, plainShot()),
      sequence({ when: SHOTS.close }, closeShot()),
      host(),
    ]),
);
