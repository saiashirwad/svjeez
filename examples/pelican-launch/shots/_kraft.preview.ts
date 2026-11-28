import { group, scene } from "svjeez";
import { H, W } from "../kit";
import { KRAFT, kraft } from "./kraft";

export default scene({ size: [W, H], duration: KRAFT, title: "Kraft shot", loop: false }, () =>
  group([kraft()]),
);
