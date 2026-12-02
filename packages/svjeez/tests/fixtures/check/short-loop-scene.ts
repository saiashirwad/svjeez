import { circle, ease, group, scene, shape, span, track } from "svjeez";
import type { Vec } from "svjeez";

export default scene({ size: [100, 50], duration: 8, loop: true, title: "Short loop" }, () =>
  group([
    shape({
      geometry: circle(5),
      fill: "#38BDF8",
      at: track<Vec>([10, 25]).to([90, 25], span(0, 3), { curve: ease.inOut }).loop(4),
      anchor: "top-left",
    }),
  ]),
);
