import assert from "node:assert/strict";
import { globe, globeShape, project } from "@svjeez/geo";
import { group, scene, shape, span } from "svjeez";
import { emitSvg } from "svjeez/render";

const land = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "patch",
      properties: { name: "Patch" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-20, -10],
            [20, -10],
            [20, 30],
            [-20, 30],
            [-20, -10],
          ],
        ],
      },
    },
  ],
};

const map = project(land, { size: [200, 100] });
const earth = globe(land, { radius: 40, facing: [0, 10], turn: { by: -360, when: span(0, 4) } });

const svg = emitSvg(
  scene({ size: [300, 120], duration: 4, title: "Geo" }, () =>
    group([
      shape({ geometry: map.region("Patch").geometry, fill: "#336699" }),
      group({ at: [250, 60] }, [
        shape({ geometry: earth.sphere, fill: "#102030" }),
        globeShape({ of: earth.land, fill: "#88AACC" }),
      ]),
    ]),
  ),
);

assert.match(svg, /<clipPath/);

assert.match(svg, /attributeName="d"/);

console.log(`projected ${map.regions.length} region and turned a globe in ${svg.length} bytes`);
