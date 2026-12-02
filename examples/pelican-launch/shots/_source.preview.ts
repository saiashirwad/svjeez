import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { SOURCE, source } from "./source";

export default scene(
  { fonts, size: [W, H], duration: SOURCE, title: "Source shot", loop: false },
  () => group([source()]),
);
