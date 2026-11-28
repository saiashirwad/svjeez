import { group, scene } from "svjeez";
import { H, W } from "../kit";
import { LACE, lace } from "./lace";

export default scene({ size: [W, H], duration: LACE, title: "Lace shot", loop: false }, () =>
  group([lace()]),
);
