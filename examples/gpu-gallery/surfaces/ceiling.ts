// Coffered pressed-tin ceiling, 1024 x 1024, tiling in x and y: four coffers of 512 between 64-unit beams.
// The beams and their crossing bosses sit on x, y = 0, 512, 1024, so those on the edge are drawn on both sides.
import { circle, linear, path, radial, rect, scene, shape } from "svjeez";
import { bevel } from "./bevel.ts";
import { n1 } from "./hash.ts";

const SIZE = 1024;
const HI = "#fbf6e8";
const LO = "#9d927a";
const BEAM = "#ded6c0";

const coffers = [256, 768].flatMap((x) => [256, 768].map((y) => [x, y] as const));
const crossings = [0, 512, 1024].flatMap((x) => [0, 512, 1024].map((y) => [x, y] as const));
// Light and shadow lines along either edge of each beam; those that would fall off the tile have a twin on the other side.
const edges = [0, 512, 1024]
  .flatMap(
    (p) =>
      [
        [p - 30, HI, 0.8],
        [p + 28, LO, 0.5],
      ] as const,
  )
  .filter(([at]) => at >= 0 && at < SIZE);
const turn = (cx: number, cy: number, a: number, x: number, y: number) =>
  `${n1(cx + x * Math.cos(a) - y * Math.sin(a))} ${n1(cy + x * Math.sin(a) + y * Math.cos(a))}`;
const dot = (x: number, y: number, r: number) =>
  `M${n1(x - r)} ${n1(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

export default scene(
  { size: [SIZE, SIZE], title: "Coffered pressed-tin ceiling", duration: 1, loop: true },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: BEAM }),
    ...edges.flatMap(([at, fill, opacity]) => [
      shape({ geometry: rect(2, SIZE), fill, opacity, offset: [at, 0] }),
      shape({ geometry: rect(SIZE, 2), fill, opacity, offset: [0, at] }),
    ]),
    ...coffers.flatMap(([cx, cy]) => {
      // Petals of the central rosette (two rings), corner arcs, and a bead border: collected as path data, drawn embossed.
      let petals = "";
      let beads = "";
      let arcs = "";

      for (const [count, from, length, width, turned] of [
        [12, 34, 150, 40, 0],
        [12, 30, 100, 24, Math.PI / 12],
        [24, 150, 178, 14, 0],
      ] as const) {
        for (let k = 0; k < count; k++) {
          const a = (k * 2 * Math.PI) / count + turned;
          const [mid, tip] = [from + (length - from) * 0.45, length];

          petals += `M${turn(cx, cy, a, from, 0)}C${turn(cx, cy, a, mid, -width / 2)} ${turn(cx, cy, a, tip - 12, -width / 3)} ${turn(cx, cy, a, tip, 0)}C${turn(cx, cy, a, tip - 12, width / 3)} ${turn(cx, cy, a, mid, width / 2)} ${turn(cx, cy, a, from, 0)}z`;
        }
      }
      for (let k = -9; k <= 9; k++) {
        for (const [x, y] of [
          [cx + k * 21.5, cy - 206],
          [cx + k * 21.5, cy + 206],
          [cx - 206, cy + k * 21.5],
          [cx + 206, cy + k * 21.5],
        ] as const) {
          beads += dot(x, y, 2.4);
        }
      }
      for (const [sx, sy] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ] as const) {
        const [px, py] = [cx + sx * 206, cy + sy * 206];

        for (const r of [34, 52, 70]) {
          arcs += `M${n1(px - sx * r)} ${n1(py)}A${r} ${r} 0 0 ${sx * sy > 0 ? 1 : 0} ${n1(px)} ${n1(py - sy * r)}`;
        }
      }

      return [
        shape({ geometry: rect(448, 448), fill: "#cbc2ab", offset: [cx - 224, cy - 224] }),
        ...bevel(cx - 224, cy - 224, 448, 448, 16, [LO, "#b8ad94", HI, "#f4eedc"]),
        shape({
          geometry: rect(416, 416),
          fill: radial({
            center: [0.5, 0.5],
            radius: [0.75, 0.75],
            stops: [
              [0, "#f1ead7"],
              [1, "#ddd4be"],
            ],
          }),
          offset: [cx - 208, cy - 208],
        }),
        shape({ geometry: path.parse(petals), fill: "#ebe4d0" }),
        shape({
          geometry: path.parse(petals),
          stroke: { paint: HI, width: 2 },
          offset: [-1.2, -1.2],
        }),
        shape({
          geometry: path.parse(petals),
          stroke: { paint: LO, width: 1.6 },
          offset: [1.2, 1.2],
          opacity: 0.8,
        }),
        shape({ geometry: path.parse(arcs), stroke: { paint: HI, width: 3 }, offset: [-1, -1] }),
        shape({
          geometry: path.parse(arcs),
          stroke: { paint: LO, width: 2.4 },
          offset: [1, 1],
          opacity: 0.75,
        }),
        shape({ geometry: path.parse(beads), fill: HI, offset: [-1, -1] }),
        shape({ geometry: path.parse(beads), fill: LO, offset: [1, 1], opacity: 0.8 }),
        shape({
          geometry: circle(30),
          fill: linear({
            angle: 135,
            stops: [
              [0, HI],
              [1, "#c9bfa6"],
            ],
          }),
          offset: [cx, cy],
        }),
        shape({
          geometry: circle(16),
          fill: linear({
            angle: 315,
            stops: [
              [0, HI],
              [1, "#b5aa90"],
            ],
          }),
          offset: [cx, cy],
        }),
      ];
    }),
    // Bosses where the beams cross.
    ...crossings.flatMap(([x, y]) => [
      shape({
        geometry: rect(48, 48),
        fill: "#e8e0cb",
        stroke: { paint: LO, width: 1.4 },
        offset: [x - 24, y - 24],
      }),
      shape({
        geometry: circle(15),
        fill: linear({
          angle: 135,
          stops: [
            [0, HI],
            [1, "#b5aa90"],
          ],
        }),
        offset: [x, y],
      }),
    ]),
  ],
);
