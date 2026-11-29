import { group, shape, circle, ellipse, path } from "svjeez";
import type { SceneElement, Vec, Layers } from "svjeez";

import { belly, body, smile } from "./blip";

const GLASS = "#FFC21A";
const SHADE = "#F2A900";
const RIM = "#E3A100";
const INK = "#26262A";
const BLUSH = "#FF8C6B";

const cap = path.parse("M104 60V42");

const wobble = path.parse("M96 128Q100 121 104 126T112 124");

interface BulbProps {
  readonly mood?: "happy" | "lost";
  readonly size?: number;
  readonly at?: Vec;
  readonly motion?: Layers;
}

/** The svjeez mascot, drawn from the favicon. `size` is its width; `at` places its center. */
export const bulb = ({
  mood = "happy",
  size = 132,
  at = [0, 0],
  motion,
}: BulbProps): SceneElement =>
  group(
    { at, anchor: "center", origin: "center", scale: size / 132, motion },
    group([
      shape({ geometry: cap, stroke: { paint: RIM, width: 7, cap: "round" } }),
      shape({ geometry: circle(9), offset: [104, 38], fill: GLASS }),
      shape({ geometry: body, fill: GLASS }),
      shape({ geometry: belly, fill: SHADE }),
      shape({ geometry: ellipse(9, 6), offset: [66, 124], fill: BLUSH, opacity: 0.55 }),
      shape({ geometry: ellipse(9, 6), offset: [142, 124], fill: BLUSH, opacity: 0.55 }),
      shape({ geometry: ellipse(7, 9), offset: [84, 110], fill: INK }),
      shape({ geometry: ellipse(7, 9), offset: [124, 110], fill: INK }),
      shape({ geometry: circle(2.4), offset: [86, 106], fill: "#FFFFFF" }),
      shape({ geometry: circle(2.4), offset: [126, 106], fill: "#FFFFFF" }),
      shape({
        geometry: mood === "happy" ? smile : wobble,
        stroke: { paint: INK, width: 4.5, cap: "round" },
      }),
    ]),
  );
