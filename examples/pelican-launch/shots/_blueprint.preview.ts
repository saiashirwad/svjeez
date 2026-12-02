import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { BLUEPRINT, blueprint } from "./blueprint";

export default scene(
  { fonts, size: [W, H], duration: BLUEPRINT, title: "Blueprint shot", loop: false },
  () => group([blueprint()]),
);
