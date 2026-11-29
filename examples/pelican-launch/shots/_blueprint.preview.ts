import { group, scene } from "svjeez";
import { H, W } from "../kit";
import { BLUEPRINT, blueprint } from "./blueprint";

export default scene(
  { size: [W, H], duration: BLUEPRINT, title: "Blueprint shot", loop: false },
  () => group([blueprint()]),
);
