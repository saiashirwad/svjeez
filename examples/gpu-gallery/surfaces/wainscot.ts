// Painted raised-panel wainscot, 1024 x 512, tiling in x (not in y: it is a strip with a chair rail on top and a
// baseboard below). Two panels of 512; the stiles sit on x = 0, 512 and 1024, so each is drawn on both tile edges.
import { linear, path, rect, scene, shape } from "svjeez";
import { bevel } from "./bevel.ts";
import { hash, n1 } from "./hash.ts";

const WIDTH = 1024;
const HEIGHT = 512;
const PAINT = "#e3dbc6";
const LIGHT = "#f6f0df";
const MID = "#d3cab3";
const SHADE = "#b5aa90";
const DEEP = "#8d8269";

const panels = [0, 512];

// Fine brush marks along the rails and stiles: long faint horizontal strokes, clear of the tile edges.
let brush = "";

for (let i = 0; i < 160; i++) {
  const y = hash(i, 1) * HEIGHT;
  const x = 4 + hash(i, 2) * (WIDTH - 200);

  brush += `M${n1(x)} ${n1(y)}h${n1(40 + hash(i, 3) * 150)}`;
}

export default scene(
  { size: [WIDTH, HEIGHT], title: "Raised-panel wainscot", duration: 1, loop: true },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: PAINT }),
    shape({ geometry: path.parse(brush), stroke: { paint: "#ffffff", width: 1.1 }, opacity: 0.1 }),
    // Chair rail: a cap, a cove and a bead, as bands of light from the top down.
    shape({
      geometry: rect(WIDTH, 64),
      fill: linear({
        angle: 90,
        stops: [
          [0, LIGHT],
          [0.14, "#fbf7ea"],
          [0.3, MID],
          [0.42, DEEP],
          [0.52, SHADE],
          [0.62, LIGHT],
          [0.8, PAINT],
          [1, MID],
        ],
      }),
    }),
    shape({ geometry: rect(WIDTH, 2.5), fill: "#ffffff", opacity: 0.6, offset: [0, 0] }),
    // Under the rail: a soft shadow on the field.
    shape({
      geometry: rect(WIDTH, 36),
      fill: linear({
        angle: 90,
        stops: [
          [0, "#6d634b"],
          [1, "#6d634b00"],
        ],
      }),
      opacity: 0.45,
      offset: [0, 64],
    }),
    ...panels.flatMap((x) => {
      const [px, py, pw, ph] = [x + 36, 118, 440, 278];

      return [
        // The opening: a sunken ground, darker where the rail above shades it.
        shape({
          geometry: rect(pw, ph),
          fill: linear({
            angle: 90,
            stops: [
              [0, "#cfc5ad"],
              [0.2, "#d9d0ba"],
              [1, "#e0d8c3"],
            ],
          }),
          offset: [px, py],
        }),
        ...bevel(px, py, pw, ph, 12, [DEEP, SHADE, "#f3edda", "#fbf7ea"]),
        // The raised plate: a lit bevel and a flat field.
        ...bevel(px + 22, py + 22, pw - 44, ph - 44, 20, ["#fbf7ea", "#f0e9d5", SHADE, DEEP]),
        shape({
          geometry: rect(pw - 84, ph - 84),
          fill: linear({
            angle: 90,
            stops: [
              [0, "#e9e2cf"],
              [1, "#e0d8c3"],
            ],
          }),
          offset: [px + 42, py + 42],
        }),
        // An inset line, double-stroked, a quarter-inch inside the plate.
        shape({
          geometry: rect(pw - 112, ph - 112),
          stroke: { paint: SHADE, width: 1.4 },
          opacity: 0.7,
          offset: [px + 56, py + 56],
        }),
        shape({
          geometry: rect(pw - 108, ph - 108),
          stroke: { paint: "#ffffff", width: 1 },
          opacity: 0.55,
          offset: [px + 58, py + 58],
        }),
      ];
    }),
    // Baseboard: a plinth with a bevelled cap.
    shape({
      geometry: rect(WIDTH, 64),
      fill: linear({
        angle: 90,
        stops: [
          [0, "#faf5e6"],
          [0.12, "#efe8d4"],
          [0.2, SHADE],
          [0.28, PAINT],
          [0.9, "#d9d0ba"],
          [1, DEEP],
        ],
      }),
      offset: [0, 448],
    }),
    shape({
      geometry: rect(WIDTH, 28),
      fill: linear({
        angle: 90,
        stops: [
          [0, "#6d634b00"],
          [1, "#6d634b"],
        ],
      }),
      opacity: 0.2,
      offset: [0, 396],
    }),
  ],
);
