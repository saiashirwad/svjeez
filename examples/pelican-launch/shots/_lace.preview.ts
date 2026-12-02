import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { LACE, lace } from "./lace";

export default scene({ fonts, size: [W, H], duration: LACE, title: "Lace shot", loop: false }, () =>
  group([lace()]),
);
