import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { SUN, sun } from "./sun";

export default scene({ fonts, size: [W, H], duration: SUN, title: "Sun shot", loop: false }, () =>
  group([sun()]),
);
