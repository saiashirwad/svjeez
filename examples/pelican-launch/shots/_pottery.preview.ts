import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { POTTERY, pottery } from "./pottery";

export default scene(
  { fonts, size: [W, H], duration: POTTERY, title: "Pottery shot", loop: false },
  () => group([pottery()]),
);
