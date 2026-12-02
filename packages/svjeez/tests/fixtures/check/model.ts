import { group, rect, scene, shape, span, track } from "svjeez";

export default scene({ size: [100, 60], duration: 2, title: "Model" }, () =>
  group([
    shape({ geometry: rect(100, 60), fill: "#111111" }),
    shape({
      key: "lost",
      geometry: rect(10, 10),
      fill: "#FFFFFF",
      at: [300, 20],
    }),
    shape({
      key: "dot",
      geometry: rect(10, 10),
      fill: "#FFFFFF",
      at: track([10, 20]).to([40, 20], span(0, 1)).to([10, 20], span(1, 1)),
    }),
  ]),
);
