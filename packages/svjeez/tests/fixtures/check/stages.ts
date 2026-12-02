import { rect, scene, sequence, shape, span, timeline } from "svjeez";

const t = timeline({ intro: 1.5, handoff: 1.5, outro: 1 });

export default scene({ size: [100, 60], timeline: t, title: "Stages" }, () =>
  sequence(
    { when: span(0, t.end) },
    shape({ key: "dot", geometry: rect(10, 10), fill: "#FFFFFF" }),
  ),
);
