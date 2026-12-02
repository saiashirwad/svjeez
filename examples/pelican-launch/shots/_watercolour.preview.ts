import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { WATERCOLOUR, watercolour } from "./watercolour";

export default scene(
  { fonts, size: [W, H], duration: WATERCOLOUR, title: "Watercolour shot", loop: false },
  () => group([watercolour()]),
);
