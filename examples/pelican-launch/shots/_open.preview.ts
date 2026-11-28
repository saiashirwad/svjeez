import { group, scene } from "svjeez";
import { H, W } from "../kit";
import { OPEN, open } from "./open";

export default scene({ size: [W, H], duration: OPEN, title: "Open shot", loop: false }, () =>
  group([open()]),
);
