import { circle, group, rect, scene, shape, span, track } from "svjeez";

export default scene({ size: [100, 60], duration: 1, title: "Off canvas" }, () =>
  group([
    shape({ geometry: rect(100, 60), fill: "#111111" }),
    shape({ key: "dot", geometry: circle(6), fill: "#FFFFFF", at: [300, 30], anchor: "top-left" }),
    shape({
      key: "bar",
      geometry: rect(10, 4),
      fill: "#FFFFFF",
      at: track([10, 50]).to([80, 50], span(0, 0.5)).rewind(0.5),
    }),
  ]),
);
