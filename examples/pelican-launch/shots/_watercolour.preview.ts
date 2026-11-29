import { group, scene } from "svjeez";
import { H, W } from "../kit";
import { WATERCOLOUR, watercolour } from "./watercolour";

export default scene(
  { size: [W, H], duration: WATERCOLOUR, title: "Watercolour shot", loop: false },
  () => group([watercolour()]),
);
