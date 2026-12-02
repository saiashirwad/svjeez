import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { KRAFT, kraft } from "./kraft";

export default scene(
  { fonts, size: [W, H], duration: KRAFT, title: "Kraft shot", loop: false },
  () => group([kraft()]),
);
