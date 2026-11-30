// Deep-green damask wallpaper, 1024 x 1024, tiling in x and y: tone-on-tone ogee lozenges with a flame-and-leaf
// fleur, quatrefoil rosettes where the lozenges meet, a pinstripe and a plaster speckle. Lozenges are centred at
// (256 + 512i, 256 + 512j) with their points on the tile edges, so the frame repeats; rosettes sit on the lattice
// corners and are drawn at 0 and 1024 so the ones on an edge appear on both sides.
import { circle, path, scene, shape } from "svjeez";
import { hash, n1 } from "./hash.ts";
import { outline } from "./outline.ts";
import type { Cubic } from "./outline.ts";

const SIZE = 1024;
const HALF = 256;
const GROUND = "#31403a";
const MOTIF = "#41544c";
const RIB = "#586c62";
const SHADE = "#27332e";
const BRASS = "#8c7d55";

const centers = [HALF, HALF + 512].flatMap((x) => [HALF, HALF + 512].map((y) => [x, y] as const));
const corners = [0, 512, 1024].flatMap((x) => [0, 512, 1024].map((y) => [x, y] as const));

const flame: ReadonlyArray<Cubic> = [
  [
    [14, -168],
    [58, -142],
    [50, -100],
  ],
  [
    [44, -70],
    [20, -58],
    [0, -46],
  ],
];
const droplet: ReadonlyArray<Cubic> = [
  [
    [10, 70],
    [40, 90],
    [34, 112],
  ],
  [
    [28, 130],
    [10, 138],
    [0, 150],
  ],
];
const leaf: ReadonlyArray<Cubic> = [
  [
    [74, -96],
    [146, -92],
    [168, -36],
  ],
  [
    [132, -52],
    [88, -34],
    [60, 4],
  ],
  [
    [48, 20],
    [34, 10],
    [30, -30],
  ],
];
const curl: ReadonlyArray<Cubic> = [
  [
    [70, 60],
    [128, 70],
    [150, 112],
  ],
  [
    [108, 100],
    [74, 98],
    [52, 72],
  ],
  [
    [38, 56],
    [30, 36],
    [32, 20],
  ],
];

let ground = "";
let ribs = "";
let frame = "";
let beads = "";

for (const [cx, cy] of centers) {
  const at = [cx, cy] as const;

  ground +=
    outline([0, -190], flame, at, 1, [1, 1], "mirror") +
    outline([0, 150], droplet, at, 1, [1, 1], "mirror");
  for (const sx of [1, -1] as const) {
    ground += outline([30, -30], leaf, at, 1, [sx, 1]) + outline([32, 20], curl, at, 1, [sx, 1]);
  }
  ribs += `M${n1(cx)} ${n1(cy - 176)}V${n1(cy - 56)}M${n1(cx)} ${n1(cy + 80)}V${n1(cy + 140)}`;

  // The ogee frame: four sides, each an S curve from one point of the lozenge to the next, point-to-point.
  for (const [sx, sy] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    frame += outline(
      [0, -HALF],
      [
        [
          [24, -168],
          [118, -150],
          [HALF * 0.6, -HALF * 0.38],
        ],
        [
          [HALF * 0.85, -HALF * 0.24],
          [HALF, -HALF * 0.14],
          [HALF, 0],
        ],
      ],
      at,
      1,
      [sx, sy],
      "open",
    );
  }
  beads += `M${n1(cx - HALF)} ${n1(cy)}m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M${n1(cx + HALF)} ${n1(cy)}m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M${n1(cx)} ${n1(cy - HALF)}m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M${n1(cx)} ${n1(cy + HALF)}m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0`;
}

// A quatrefoil: four petals and a seed, on each corner of the lattice.
let rosettes = "";

for (const [cx, cy] of corners) {
  for (let k = 0; k < 4; k++) {
    const petal: readonly [Cubic, Cubic] = [
      [
        [20, -50],
        [22, -92],
        [0, -116],
      ],
      [
        [-22, -92],
        [-20, -50],
        [0, -30],
      ],
    ];
    const a = (k * Math.PI) / 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const turn = (x: number, y: number) => `${n1(cx + x * c - y * s)} ${n1(cy + x * s + y * c)}`;
    const [[a1, a2, a3], [b1, b2, b3]] = petal;

    rosettes += `M${turn(0, -30)}C${turn(...a1)} ${turn(...a2)} ${turn(...a3)}C${turn(...b1)} ${turn(...b2)} ${turn(...b3)}z`;
  }
}

// Plaster: a fine speckle, kept clear of the tile edge so nothing needs a twin on the other side.
let lightFleck = "";
let darkFleck = "";

for (let i = 0; i < 900; i++) {
  const x = 4 + hash(i, 1) * (SIZE - 8);
  const y = 4 + hash(i, 2) * (SIZE - 8);
  const r = 0.5 + hash(i, 3) * 1.2;
  const d = `M${n1(x - r)} ${n1(y)}a${n1(r)} ${n1(r)} 0 1 0 ${n1(2 * r)} 0a${n1(r)} ${n1(r)} 0 1 0 ${n1(-2 * r)} 0`;

  if (hash(i, 4) < 0.5) {
    lightFleck += d;
  } else {
    darkFleck += d;
  }
}

// Pinstripe: a fine pair of lines every 128 units, off the lozenge points.
let stripes = "";

for (let x = 64; x < SIZE; x += 128) {
  stripes += `M${x} 0V${SIZE}M${x + 7} 0V${SIZE}`;
}

export default scene(
  { size: [SIZE, SIZE], title: "Damask wallpaper", duration: 1, loop: true },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: GROUND }),
    shape({
      geometry: path.parse(stripes),
      stroke: { paint: "#4a5c54", width: 1.2 },
      opacity: 0.55,
    }),
    shape({ geometry: path.parse(darkFleck), fill: SHADE, opacity: 0.45 }),
    shape({ geometry: path.parse(lightFleck), fill: "#5a6d63", opacity: 0.3 }),
    shape({
      geometry: path.parse(frame),
      stroke: { paint: RIB, width: 2.4, cap: "round" },
      opacity: 0.8,
    }),
    shape({ geometry: path.parse(rosettes), fill: MOTIF }),
    shape({ geometry: path.parse(rosettes), stroke: { paint: RIB, width: 1.4 }, opacity: 0.7 }),
    shape({ geometry: path.parse(ground), fill: SHADE, opacity: 0.55, offset: [2.5, 3] }),
    shape({ geometry: path.parse(ground), fill: MOTIF }),
    shape({ geometry: path.parse(ground), stroke: { paint: RIB, width: 1.4 }, opacity: 0.75 }),
    shape({
      geometry: path.parse(ribs),
      stroke: { paint: RIB, width: 1.6, cap: "round" },
      opacity: 0.6,
    }),
    shape({ geometry: path.parse(beads), fill: BRASS, opacity: 0.8 }),
    ...centers.map(([cx, cy]) =>
      shape({ geometry: circle(14), fill: BRASS, opacity: 0.75, offset: [cx, cy] }),
    ),
    ...corners.map(([cx, cy]) =>
      shape({ geometry: circle(7), fill: BRASS, opacity: 0.75, offset: [cx, cy] }),
    ),
  ],
);
