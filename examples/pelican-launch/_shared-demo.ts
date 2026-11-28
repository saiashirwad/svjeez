/**
 * A shared-element transition: two shots in a `series({ share: "horizon" })`. The horizon morphs from a small flat arc
 * into a big curved one over the shots' 1.2 s overlap, while the backgrounds crossfade and the circle stays put.
 */
import {
  circle,
  ease,
  enter,
  exit,
  group,
  rect,
  scene,
  sequence,
  series,
  shape,
  span,
} from "svjeez";
import type { Paint } from "svjeez";
import { H, W, clay, horizon, ivory, oat, slate } from "./kit";

const FADE = 1.2;
const LENGTH = 2;

const shot = (fill: Paint, line: Paint, top: number, radius: number, sweep: number, i: number) => {
  const world = horizon(top, radius);

  return sequence({ when: span(0, LENGTH) }, [
    group(
      {
        motion: [
          i > 0 && enter(span(0, FADE), { curve: ease.inOut }),
          i === 0 && exit(span(LENGTH - FADE, FADE), { curve: ease.inOut }),
        ],
      },
      [
        shape({ geometry: rect(W, H), fill }),
        shape({
          key: "horizon",
          geometry: world.visible(sweep),
          offset: world.center,
          stroke: { paint: line, width: i === 0 ? 4 : 10, cap: "round" },
        }),
      ],
    ),
  ]);
};

export default scene(
  {
    size: [W, H],
    duration: 2 * LENGTH - FADE,
    title: "Shared horizon",
    desc: "A flat clay arc low on ivory bends into a tall dark arc on oat while a circle holds still.",
    loop: false,
    still: 2 * LENGTH - FADE,
  },
  () =>
    group([
      series({ gap: -FADE, share: "horizon" }, [
        shot(ivory, clay, 560, 2400, 24, 0),
        shot(oat, slate, 240, 420, 150, 1),
      ]),
      shape({ geometry: circle(36), at: [W / 2, 200], fill: slate }),
    ]),
);
