import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { THEORY, theory } from "./theory";

export default scene(
  { fonts, size: [W, H], duration: THEORY, title: "Theory shot", loop: false },
  () => group([theory()]),
);
