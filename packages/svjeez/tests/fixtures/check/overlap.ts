import { circle, scene, shape, span, track } from "svjeez";
import type { Vec } from "svjeez";

export default scene({ size: [100, 60], duration: 4, title: "Overlap" }, () => {
  const dot = track<Vec>([10, 30]).to([60, 30], span(0, 1)).set([10, 10], span(0.5));

  return shape({ geometry: circle(4), at: dot, anchor: "top-left", fill: "#FF0000" });
});
