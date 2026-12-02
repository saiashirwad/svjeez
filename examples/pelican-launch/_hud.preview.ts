import { group, rect, scene, shape } from "svjeez";
import { fonts, H, W } from "./kit";
import { odometer } from "./hud";

const LENGTH = 20;

export default scene(
  { fonts, size: [W, H], duration: LENGTH, title: "Odometer HUD", loop: false },
  () =>
    group([
      shape({ geometry: rect(1130, H), fill: "#0E0E0D" }),
      shape({ geometry: rect(W - 1130, H), at: [1130, 0], fill: "#F3EFE4" }),
      odometer({ length: LENGTH }),
    ]),
);
