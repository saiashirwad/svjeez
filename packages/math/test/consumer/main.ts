import { axes, brace, compass, crossings, plane, tex } from "@svjeez/math";
import type { Plane, TexProps } from "@svjeez/math";
import { group, scene, shape, span, track } from "svjeez";

const graph: Plane = plane({ x: [-2, 2], y: [0, 4], size: [200, 100] });
const props: TexProps = { size: 32, fill: "#000000", source: "x^2", draw: 1 };
const amount = track(0).to(1, span(0, 1));
const [apex] = crossings({ center: [0, 0], radius: 10 }, { center: [10, 0], radius: 10 });

export default scene({ size: [300, 200], duration: 2, title: "Consumer" }, () =>
  group([
    tex(props),
    axes({ plane: graph, stroke: { paint: "#000000" } }),
    shape({
      geometry: amount.map((t) =>
        graph
          .transform([
            [1, t],
            [0, 1],
          ])
          .grid(),
      ),
      stroke: { paint: "#000000" },
    }),
    shape({
      geometry: brace(tex.measure("x^2", { size: 32 }).width),
      stroke: { paint: "#000000" },
    }),
    shape({ geometry: compass([0, 0], apex ?? [1, 0]), stroke: { paint: "#000000" } }),
  ]),
);
