import {
  circle,
  ease,
  group,
  line,
  merge,
  polar,
  polygon,
  rect,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { geist, mono } from "../../fonts/faces";

const WIDTH = 1600;
const HEIGHT = 1100;
const DURATION = 10;
const PAPER = "#0d3f7a";
const INK = "#dcefff";
const SOFT = "#8cc4f5";
const TURN = { curve: ease.linear } as const;

const gearCenter: Vec = [470, 560];
const driveTeeth = 24;
const pinionTeeth = 12;
const driveRadius = 230;
const pinionRadius = 115;
const pinionCenter: Vec = [gearCenter[0] + driveRadius + pinionRadius, gearCenter[1]];

// A spur gear outline: trapezoid teeth around a pitch circle, the first tooth centered on `phase` degrees.
const gearOutline = (teeth: number, radius: number, phase: number) => {
  const pitch = 360 / teeth;
  const module = (2 * radius) / teeth;
  const points: Array<Vec> = [];

  for (let i = 0; i < teeth; i++) {
    const a = phase + i * pitch;

    points.push(
      polar(radius - 1.25 * module, a - 0.3 * pitch),
      polar(radius + module, a - 0.15 * pitch),
      polar(radius + module, a + 0.15 * pitch),
      polar(radius - 1.25 * module, a + 0.3 * pitch),
    );
  }

  return polygon(points);
};

// A dimension: extension lines, a line with arrowheads between them, and a label that interrupts it.
// A positive gap puts the line to the left of the way from `from` to `to` (below, for a left-to-right dimension).
const dimension = (from: Vec, to: Vec, gap: number, label: string): Array<SceneElement> => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const along: Vec = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const side: Vec = [-along[1], along[0]];
  const a: Vec = [from[0] + side[0] * gap, from[1] + side[1] * gap];
  const b: Vec = [to[0] + side[0] * gap, to[1] + side[1] * gap];
  const beyond = Math.sign(gap) * 7;
  const head = (tip: Vec, dir: number) =>
    polygon(
      tip,
      [tip[0] + along[0] * 13 * dir + side[0] * 3.5, tip[1] + along[1] * 13 * dir + side[1] * 3.5],
      [tip[0] + along[0] * 13 * dir - side[0] * 3.5, tip[1] + along[1] * 13 * dir - side[1] * 3.5],
    );
  const mid: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

  return [
    shape({
      geometry: merge(
        line(from, [a[0] + side[0] * beyond, a[1] + side[1] * beyond]),
        line(to, [b[0] + side[0] * beyond, b[1] + side[1] * beyond]),
      ),
      stroke: { paint: INK, width: 0.8 },
    }),
    shape({ geometry: line(a, b), stroke: { paint: INK, width: 0.9 } }),
    shape({ geometry: merge(head(a, 1), head(b, -1)), fill: INK }),
    group({ offset: mid, rotate: Math.abs(along[1]) > 0.5 ? -90 : 0 }, [
      shape({ geometry: rect(label.length * 8.2 + 14, 16, { anchor: "center" }), fill: PAPER }),
      text({ font: mono, size: 13, at: [0, 0], anchor: "center", fill: INK }, label),
    ]),
  ];
};

const callout = (from: Vec, to: Vec, n: string, label: string): Array<SceneElement> => [
  shape({ geometry: line(from, to), stroke: { paint: SOFT, width: 0.8 } }),
  shape({ geometry: circle(3), offset: from, fill: SOFT }),
  shape({ geometry: circle(13), offset: to, fill: PAPER, stroke: { paint: INK, width: 1 } }),
  text({ font: mono, size: 13, at: to, anchor: "center", fill: INK }, n),
  text(
    { font: mono, size: 11, at: [to[0] + 22, to[1] + 4], anchor: "baseline-left", fill: SOFT },
    label,
  ),
];

const hatch = (width: number, height: number, step: number) =>
  merge(
    ...Array.from({ length: Math.ceil((width + height) / step) }, (_, i) =>
      line([i * step - height, height], [i * step, 0]),
    ),
  );

// The stepped shaft, drawn as a section: its outline above and below the axis y = 0.
const halves = [
  [0, 56],
  [86, 56],
  [86, 82],
  [250, 82],
  [250, 56],
  [330, 56],
  [330, 40],
  [420, 40],
] as const;
const shaft = polygon([
  ...halves.map(([x, h]): Vec => [x, -h]),
  ...[...halves].reverse().map(([x, h]): Vec => [x, h]),
]);

const crank: Vec = [1170, 740];
const crankRadius = 72;
const rodLength = 232;
const spin = track(0).to(720, span(0, DURATION), TURN);

export default scene(
  {
    size: [WIDTH, HEIGHT],
    duration: DURATION,
    title: "Gear train drawing",
    desc: "A technical drawing of a meshing gear pair, a stepped shaft section and a slider-crank, with dimension lines.",
    loop: true,
  },
  () =>
    group([
      shape({ geometry: rect(WIDTH, HEIGHT), fill: PAPER }),
      shape({
        geometry: merge(
          ...Array.from({ length: 39 }, (_, i) =>
            line([40 + i * 40, 30], [40 + i * 40, HEIGHT - 30]),
          ),
          ...Array.from({ length: 26 }, (_, i) =>
            line([30, 40 + i * 40], [WIDTH - 30, 40 + i * 40]),
          ),
        ),
        stroke: { paint: INK, width: 0.5 },
        opacity: 0.1,
      }),
      shape({
        geometry: rect(WIDTH - 60, HEIGHT - 60),
        at: [30, 30],
        stroke: { paint: INK, width: 2.5 },
      }),
      shape({
        geometry: rect(WIDTH - 90, HEIGHT - 90),
        at: [45, 45],
        stroke: { paint: INK, width: 0.8 },
      }),

      // Zone marks along the border.
      ...Array.from({ length: 8 }, (_, i) => [
        text(
          {
            font: mono,
            size: 10,
            at: [45 + (i + 0.5) * ((WIDTH - 90) / 8), 39],
            anchor: "center",
            fill: SOFT,
          },
          String(i + 1),
        ),
        text(
          {
            font: mono,
            size: 10,
            at: [45 + (i + 0.5) * ((WIDTH - 90) / 8), HEIGHT - 38],
            anchor: "center",
            fill: SOFT,
          },
          String(i + 1),
        ),
      ]).flat(),
      ...["A", "B", "C", "D", "E", "F"].flatMap((letter, i) => [
        text(
          {
            font: mono,
            size: 10,
            at: [38, 45 + (i + 0.5) * ((HEIGHT - 90) / 6)],
            anchor: "center",
            fill: SOFT,
          },
          letter,
        ),
        text(
          {
            font: mono,
            size: 10,
            at: [WIDTH - 38, 45 + (i + 0.5) * ((HEIGHT - 90) / 6)],
            anchor: "center",
            fill: SOFT,
          },
          letter,
        ),
      ]),

      // Centerlines.
      shape({
        geometry: merge(
          line([gearCenter[0] - 290, gearCenter[1]], [pinionCenter[0] + 190, pinionCenter[1]]),
          line([gearCenter[0], gearCenter[1] - 290], [gearCenter[0], gearCenter[1] + 290]),
          line([pinionCenter[0], pinionCenter[1] - 170], [pinionCenter[0], pinionCenter[1] + 170]),
        ),
        stroke: { paint: SOFT, width: 0.8, dash: [26, 5, 4, 5] },
      }),
      shape({
        geometry: circle(driveRadius),
        offset: gearCenter,
        stroke: { paint: SOFT, width: 0.7, dash: [14, 4, 3, 4] },
      }),
      shape({
        geometry: circle(pinionRadius),
        offset: pinionCenter,
        stroke: { paint: SOFT, width: 0.7, dash: [14, 4, 3, 4] },
      }),

      // The drive gear and the pinion turn in opposite directions at 2:1.
      group(
        { offset: gearCenter, origin: "own", rotate: track(0).to(360, span(0, DURATION), TURN) },
        [
          shape({
            geometry: gearOutline(driveTeeth, driveRadius, 0),
            fill: "#ffffff0d",
            stroke: { paint: INK, width: 1.4, join: "sharp" },
          }),
          shape({ geometry: circle(driveRadius - 34), stroke: { paint: INK, width: 0.8 } }),
          shape({ geometry: circle(40), stroke: { paint: INK, width: 1.2 } }),
          shape({ geometry: circle(28), stroke: { paint: INK, width: 0.8 } }),
          shape({
            geometry: rect(10, 8),
            at: [0, -28],
            anchor: "bottom",
            stroke: { paint: INK, width: 0.8 },
          }),
          ...Array.from({ length: 6 }, (_, i) =>
            shape({
              geometry: circle(24),
              offset: polar(118, i * 60 + 30),
              stroke: { paint: INK, width: 1 },
            }),
          ),
          ...Array.from({ length: 6 }, (_, i) =>
            shape({
              geometry: circle(4),
              offset: polar(176, i * 60),
              stroke: { paint: SOFT, width: 0.8 },
            }),
          ),
          shape({
            geometry: line([0, 0], [driveRadius - 34, 0]),
            stroke: { paint: "#ffd166", width: 1.2 },
          }),
          text(
            {
              font: mono,
              size: 11,
              at: [driveRadius - 40, -6],
              anchor: "baseline-right",
              fill: "#ffd166",
            },
            "0",
          ),
        ],
      ),
      group(
        { offset: pinionCenter, origin: "own", rotate: track(0).to(-720, span(0, DURATION), TURN) },
        [
          shape({
            geometry: gearOutline(pinionTeeth, pinionRadius, 180 + 360 / pinionTeeth / 2),
            fill: "#ffffff0d",
            stroke: { paint: INK, width: 1.4, join: "sharp" },
          }),
          shape({ geometry: circle(pinionRadius - 30), stroke: { paint: INK, width: 0.8 } }),
          shape({ geometry: circle(24), stroke: { paint: INK, width: 1.2 } }),
          shape({ geometry: circle(15), stroke: { paint: INK, width: 0.8 } }),
          ...Array.from({ length: 4 }, (_, i) =>
            shape({
              geometry: circle(15),
              offset: polar(62, i * 90 + 45),
              stroke: { paint: INK, width: 1 },
            }),
          ),
          shape({
            geometry: line([0, 0], [pinionRadius - 30, 0]),
            stroke: { paint: "#ffd166", width: 1.2 },
          }),
        ],
      ),

      ...dimension(
        [gearCenter[0] - 249.2, gearCenter[1] + 255],
        [gearCenter[0] + 249.2, gearCenter[1] + 255],
        40,
        "OD 498.40",
      ),
      ...dimension(
        [pinionCenter[0] - 134.2, pinionCenter[1] + 140],
        [pinionCenter[0] + 134.2, pinionCenter[1] + 140],
        40,
        "OD 268.30",
      ),
      ...dimension(
        [gearCenter[0], gearCenter[1]],
        [pinionCenter[0], pinionCenter[1]],
        350,
        "CENTER DISTANCE 345.00",
      ),
      ...callout(polar(226, -140, gearCenter), [210, 210], "1", "DRIVE GEAR  Z=24  M=19.2"),
      ...callout(polar(100, -50, pinionCenter), [740, 210], "2", "PINION  Z=12  M=19.2"),

      // The shaft section.
      text(
        { font: geist, size: 20, at: [1060, 118], anchor: "baseline-left", fill: INK },
        "SECTION A-A",
      ),
      text(
        { font: mono, size: 11, at: [1060, 136], anchor: "baseline-left", fill: SOFT },
        "SCALE 1:2   SHAFT, 4140 STEEL, Q&T",
      ),
      shape({
        geometry: line([1030, 270], [1520, 270]),
        stroke: { paint: SOFT, width: 0.8, dash: [26, 5, 4, 5] },
      }),
      group({ offset: [1060, 270], clip: shaft }, [
        shape({
          geometry: hatch(420, 164, 9),
          offset: [0, -82],
          stroke: { paint: SOFT, width: 0.8 },
        }),
      ]),
      group({ offset: [1060, 270] }, [
        shape({ geometry: shaft, stroke: { paint: INK, width: 1.5, join: "sharp" } }),
        shape({
          geometry: merge(
            line([86, -56], [86, 56]),
            line([250, -56], [250, 56]),
            line([330, -40], [330, 40]),
          ),
          stroke: { paint: INK, width: 0.8 },
        }),
      ]),
      ...dimension([1060, 340], [1480, 340], 94, "420.00"),
      ...dimension([1060, 340], [1146, 340], 44, "86"),
      ...dimension([1146, 340], [1310, 340], 44, "164"),
      ...dimension([1310, 188], [1310, 352], -210, "Ø164 h6"),
      text(
        { font: mono, size: 9, at: [1062, 168], anchor: "baseline-left", fill: SOFT },
        "CHAMFER 1.5 x 45, BREAK EDGES 0.3",
      ),

      // The slider-crank: the crank turns twice per loop and the slider follows.
      text(
        { font: geist, size: 20, at: [1060, 540], anchor: "baseline-left", fill: INK },
        "DETAIL C",
      ),
      text(
        { font: mono, size: 11, at: [1060, 558], anchor: "baseline-left", fill: SOFT },
        "SLIDER-CRANK  STROKE 144.00",
      ),
      shape({
        geometry: line([crank[0] - 120, crank[1]], [crank[0] + 400, crank[1]]),
        stroke: { paint: SOFT, width: 0.8, dash: [26, 5, 4, 5] },
      }),
      ...[-50, 36].map((y) =>
        group({ offset: [1320, crank[1] + y], clip: rect(220, 14) }, [
          shape({ geometry: hatch(220, 14, 8), stroke: { paint: SOFT, width: 0.7 } }),
        ]),
      ),
      shape({
        geometry: merge(
          line([1320, crank[1] - 36], [1540, crank[1] - 36]),
          line([1320, crank[1] + 36], [1540, crank[1] + 36]),
        ),
        stroke: { paint: INK, width: 1.4 },
      }),
      shape({
        geometry: circle(crankRadius + 12),
        offset: crank,
        stroke: { paint: INK, width: 1.2 },
      }),
      shape({
        geometry: circle(crankRadius),
        offset: crank,
        stroke: { paint: SOFT, width: 0.7, dash: [14, 4, 3, 4] },
      }),
      group({ offset: crank, origin: "own", rotate: spin }, [
        shape({
          geometry: polygon([0, -14], [crankRadius, -9], [crankRadius, 9], [0, 14]),
          fill: "#ffffff14",
          stroke: { paint: INK, width: 1.3 },
        }),
        shape({ geometry: circle(14), stroke: { paint: INK, width: 1.2 } }),
        shape({ geometry: circle(6), offset: [crankRadius, 0], stroke: { paint: INK, width: 1 } }),
      ]),
      group(
        {
          offset: spin.map((deg) => polar(crankRadius, deg, crank)),
          origin: "own",
          rotate: spin.map(
            (deg) =>
              -(Math.asin((crankRadius * Math.sin((deg * Math.PI) / 180)) / rodLength) * 180) /
              Math.PI,
          ),
        },
        [
          shape({
            geometry: polygon([0, -7], [rodLength, -5], [rodLength, 5], [0, 7]),
            fill: "#ffffff14",
            stroke: { paint: INK, width: 1.3 },
          }),
          shape({ geometry: circle(3), stroke: { paint: INK, width: 1 } }),
        ],
      ),
      group(
        {
          offset: spin.map((deg) => [
            crank[0] +
              crankRadius * Math.cos((deg * Math.PI) / 180) +
              Math.sqrt(rodLength ** 2 - (crankRadius * Math.sin((deg * Math.PI) / 180)) ** 2),
            crank[1],
          ]),
        },
        [
          shape({
            geometry: rect(56, 52, { anchor: "center" }),
            fill: "#ffffff14",
            stroke: { paint: INK, width: 1.3 },
          }),
          shape({ geometry: circle(3), stroke: { paint: INK, width: 1 } }),
          shape({
            geometry: merge(line([-28, -17], [28, -17]), line([-28, 17], [28, 17])),
            stroke: { paint: SOFT, width: 0.7 },
          }),
        ],
      ),
      ...dimension(
        [crank[0] + rodLength - crankRadius, crank[1] - 36],
        [crank[0] + rodLength + crankRadius, crank[1] - 36],
        -40,
        "144.00",
      ),
      ...callout([crank[0] - 40, crank[1] - 50], [1080, 625], "3", "CRANK  R=72"),
      ...callout([1500, crank[1] + 43], [1400, 850], "4", "HOUSING"),

      // The title block.
      shape({ geometry: rect(480, 128), at: [1075, 927], stroke: { paint: INK, width: 1.5 } }),
      shape({
        geometry: merge(
          line([1075, 959], [1555, 959]),
          line([1075, 991], [1555, 991]),
          line([1075, 1023], [1555, 1023]),
          line([1290, 927], [1290, 1055]),
          line([1430, 991], [1430, 1055]),
        ),
        stroke: { paint: INK, width: 0.8 },
      }),
      text(
        { font: geist, size: 17, at: [1085, 950], anchor: "baseline-left", fill: INK },
        "GEAR TRAIN ASSEMBLY",
      ),
      text(
        { font: mono, size: 10, at: [1300, 950], anchor: "baseline-left", fill: SOFT },
        "DWG NO. GT-0240-A",
      ),
      text(
        { font: mono, size: 10, at: [1085, 981], anchor: "baseline-left", fill: SOFT },
        "DRAWN  J. HOLLIS",
      ),
      text(
        { font: mono, size: 10, at: [1300, 981], anchor: "baseline-left", fill: SOFT },
        "CHECKED  M. OKAFOR   REV C",
      ),
      text(
        { font: mono, size: 10, at: [1085, 1013], anchor: "baseline-left", fill: SOFT },
        "MATERIAL  4140 STEEL",
      ),
      text(
        { font: mono, size: 10, at: [1300, 1013], anchor: "baseline-left", fill: SOFT },
        "FINISH  BLACK OXIDE",
      ),
      text(
        { font: mono, size: 10, at: [1085, 1045], anchor: "baseline-left", fill: SOFT },
        "SCALE 1:2   MM",
      ),
      text(
        { font: mono, size: 10, at: [1300, 1045], anchor: "baseline-left", fill: SOFT },
        "SHEET 1 OF 1",
      ),
      text(
        { font: mono, size: 10, at: [1440, 1045], anchor: "baseline-left", fill: SOFT },
        "ISO 2768-m",
      ),
      text(
        { font: mono, size: 8, at: [65, 1042], anchor: "baseline-left", fill: SOFT },
        "ALL DIMENSIONS IN MILLIMETRES. TOLERANCES PER ISO 2768-m UNLESS NOTED. DO NOT SCALE THE DRAWING.",
      ),
    ]),
);
