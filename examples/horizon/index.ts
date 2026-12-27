import { ease, group, scene, span, track } from "svjeez";
import type { Keyframe, Vec } from "svjeez";
import { geist, mono } from "../fonts/faces";
import { aura, disk, shock } from "./disk";
import { flash, hud, lens, reticle, title } from "./hud";
import { H, W, t } from "./kit";
import { hole, jets } from "./shadow";
import { backdrop, nebula, stars, warp } from "./sky";

/** Ignition rattles the camera: 20 swings from side to side that die away over 0.9 s. */
const rattle = track<number>([
  [t.ignite.start, 0],
  ...Array.from({ length: 20 }, (_, k): Keyframe<number> => [
    t.ignite.start + (k + 1) * 0.045,
    (k % 2 === 0 ? -1 : 1) * (1 - (k + 1) / 20),
    ease.linear,
  ]),
]);

export default scene(
  {
    size: [W, H],
    timeline: t,
    title: "Falling into a black hole",
    desc: "A black hole forms out of the dark: an accretion disk spirals together, its shadow and lensed photon ring open, jets ignite with a shockwave, a HUD tracks it, and then the camera falls through the horizon into black and the sky returns.",
    fonts: { sans: geist, mono },
    still: t.title.at(1.5),
  },
  ({ center }) => [
    backdrop,
    group(
      {
        origin: { own: center },
        scale: track(1)
          .to(1.1, span(t.hud.start, t.collapse.start - t.hud.start), { curve: ease.inOut })
          .set(1, t.black),
        rotate: rattle.map((swing) => 0.8 * swing),
        motion: { offset: rattle.map((swing): Vec => [9 * swing, 6 * swing]) },
      },
      [
        nebula,
        stars,
        group({ at: center }, [disk("far"), aura, jets, hole, disk("near"), shock, reticle, warp]),
      ],
    ),
    flash,
    hud,
    title,
    lens,
  ],
);
