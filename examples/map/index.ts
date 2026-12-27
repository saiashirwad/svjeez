import { alpha, exit, group, radial, scene, shape, track } from "svjeez";
import { noise } from "svjeez/fx";

import { chrome } from "./chrome";
import { MAP, cinzel, t, uncial } from "./kit";
import { labels } from "./labels";
import { cameraTransform, dashes, live } from "./route";
import { terrain } from "./terrain";

/**
 * The map is drawn twice: once inking itself in, and once still, for the camera to zoom. Chromium keeps every animated
 * element on a raster of its own, and hundreds of them under one zoom fall behind and flash blank.
 */
const atlas = (intro: boolean) => [terrain(intro), labels(intro), chrome(intro), !intro && dashes];

const SWAP = t.inking.at(-0.1);

export default scene(
  {
    size: [960, 540],
    timeline: t,
    title: "Fantasy map of the Western Reaches",
    desc: "A hand-inked fantasy map of the Western Reaches draws itself: coastlines, mountain ranges, forests, rivers and lettered place names. Then the view zooms in on the village of Bramblecott and follows a dashed red route east past the Ford of Glass, Elderhall, the Gate of Teeth and Ashfall to the smoking Mount Cinder, before pulling back to the whole map.",
    fonts: { sans: cinzel, title: uncial },
    still: t.home.start - 0.1,
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: MAP.sea }),
    group([
      group({ opacity: track(1).set(0, SWAP) }, atlas(true)),
      group(
        { ...cameraTransform, opacity: track(0).set(1, SWAP), motion: exit(t.home) },
        atlas(false),
      ),
      live,
    ]),
    shape({
      geometry: canvas.rect,
      fill: noise({
        frequency: 0.9,
        octaves: 2,
        seed: 4,
        stops: [
          [0.218, "#00000000"],
          [1, alpha("#000000", 0.086)],
        ],
      }),
    }),
    shape({
      geometry: canvas.rect,
      fill: radial({
        center: [480, 270],
        radius: [720, 405],
        stops: [
          [0.55, "#00000000"],
          [1, alpha("#000000", 0.2)],
        ],
      }),
    }),
  ],
);
