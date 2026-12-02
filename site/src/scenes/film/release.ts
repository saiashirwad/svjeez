import { ease, group, scene, shape, span, track } from "svjeez";
import { fonts, theme } from "./ink";
import { commit, pipeline, route, signOff } from "./pipeline";

export const direct = ["build", "preview", "production"] as const;
export const stages = ["build", "preview", "approval", "production"] as const;

const leg = route(stages);
const progress = track(0)
  .to(leg.position.preview, span(0.6, 1.1), { curve: ease.inOut })
  .to(leg.position.approval, span(2.4, 1.5), { curve: ease.inOut })
  .to(1, span(6, 1.5), { curve: ease.inOut });

/** The standalone file built by the command in the film. */
export default scene(
  {
    title: "Release to production",
    desc: `Commit ${commit} passes preview, waits for approval, then deploys to production.`,
    fonts,
    size: [1280, 440],
    duration: 9,
    still: 8,
    loop: false,
    theme,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.paper }),
      group(
        { offset: [120, 172] },
        pipeline(stages, {
          progress,
          gateMark: signOff(span(5.2, 0.4)),
        }),
      ),
    ]),
);
