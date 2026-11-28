import { group, scene } from "svjeez";
import { H, W } from "../kit";
import { GLOBE, globe } from "./globe";

export default scene({ size: [W, H], duration: GLOBE, title: "Globe shot", loop: false }, () =>
  group([globe()]),
);
