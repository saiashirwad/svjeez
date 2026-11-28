import { rect, scene, shape, stack } from "svjeez";

export default scene({ size: [100, 60], duration: 2, title: "Unpainted" }, () =>
  stack([shape({ geometry: rect(10, 10), fill: "#FF0000" }), shape({ geometry: rect(10, 10) })]),
);
