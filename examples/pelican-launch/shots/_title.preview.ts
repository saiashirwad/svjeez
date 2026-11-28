import { group, scene } from "svjeez";
import { H, W } from "../kit";
import { TITLE, title } from "./title";

export default scene({ size: [W, H], duration: TITLE, title: "Title shot", loop: false }, () =>
  group([title()]),
);
