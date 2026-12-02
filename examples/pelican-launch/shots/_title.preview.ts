import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { TITLE, title } from "./title";

export default scene(
  { fonts, size: [W, H], duration: TITLE, title: "Title shot", loop: false },
  () => group([title()]),
);
