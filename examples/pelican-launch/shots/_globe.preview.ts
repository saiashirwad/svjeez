import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { GLOBE, globe } from "./globe";

export default scene(
  { fonts, size: [W, H], duration: GLOBE, title: "Globe shot", loop: false },
  () => group([globe()]),
);
