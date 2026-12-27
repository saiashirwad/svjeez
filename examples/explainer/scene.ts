import { ease, scene, span, track } from "svjeez";
import { blip } from "../blip";
import { boing, flash, flip, glance, HOP, kick } from "./moves";

const frame = { size: [208, 300], duration: HOP, title: "Blip hops" } as const;
const [rise, fall] = span(0.4, 0.4).chain(0.4);

export const hop = track([0, 100])
  .to([0, 10], rise, { curve: ease.out })
  .to([0, 100], fall, { curve: ease.in });

// oxfmt-ignore
export default scene(frame, () => blip({
  body: [{ offset: hop }, flip()],
  stretch: boing(),
  glow: flash(),
  look: glance(),
  feet: kick(),
}));
