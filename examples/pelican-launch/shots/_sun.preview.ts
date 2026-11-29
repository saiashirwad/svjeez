import { group, scene } from "svjeez";
import { H, W } from "../kit";
import { SUN, sun } from "./sun";

export default scene({ size: [W, H], duration: SUN, title: "Sun shot", loop: false }, () =>
  group([sun()]),
);
