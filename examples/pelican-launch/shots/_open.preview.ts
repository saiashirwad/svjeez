import { group, scene } from "svjeez";
import { fonts, H, W } from "../kit";
import { OPEN, open } from "./open";

export default scene({ fonts, size: [W, H], duration: OPEN, title: "Open shot", loop: false }, () =>
  group([open()]),
);
