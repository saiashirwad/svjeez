import { group, scene } from "svjeez";
import { H, W } from "../kit";
import { SOURCE, source } from "./source";

export default scene({ size: [W, H], duration: SOURCE, title: "Source shot", loop: false }, () =>
  group([source()]),
);
