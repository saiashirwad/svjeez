import {
  around,
  circle,
  ease,
  ellipse,
  group,
  line,
  moved,
  path,
  rect,
  scene,
  shape,
  span,
  tokens,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { theme } from "../../../examples/colors";
import { BLIP, blip, GROUND, pivot } from "./blip";

const paint = tokens({
  light: {
    cloud: "#FFFFFF",
    haze: "#C0E4D5",
    ridge: "#91D2B4",
    field: "#73BF90",
    grass: "#ACDB77",
    blade: "#72B459",
    pine: "#368C71",
    leaf: "#56AC74",
    bark: "#366657",
    cord: "#243E4C",
    petal: "#FFFDF0",
    shade: "#86C65D",
  },
  dark: {
    cloud: "#30486B",
    haze: "#314765",
    ridge: "#285665",
    field: "#236060",
    grass: "#29705D",
    blade: "#379074",
    pine: "#133D45",
    leaf: "#20524F",
    bark: "#102F3C",
    cord: "#EEE8CD",
    petal: "#F4EAD1",
    shade: "#1C574D",
  },
});
const breeze = track(0)
  .to(1, span(0, 3), { curve: ease.inOut })
  .to(-1, span(3, 5), { curve: ease.inOut })
  .to(0, span(8, 4), { curve: ease.inOut });
const cloud = path.parse(
  "M-72 0C-98 0 -94 -34 -64 -34C-64 -64 -32 -77 -12 -59C5 -103 62 -86 60 -42C98 -46 106 0 78 0Z",
);
const trees = [
  [50, 551, 1.4],
  [106, 558, 0.85],
  [157, 570, 0.55],
  [728, 560, 0.48],
  [785, 548, 0.82],
  [1418, 529, 0.64],
  [1470, 532, 1.2],
  [1541, 546, 1.65],
] as const;
const flowers = [
  [124, 639, 1],
  [170, 624, 0.65],
  [657, 629, 0.7],
  [815, 598, 1],
  [854, 609, 0.6],
  [929, 554, 0.52],
  [1183, 561, 0.76],
  [1213, 574, 0.5],
  [1375, 633, 1.1],
  [1423, 628, 0.65],
] as const;

export default scene(
  {
    size: [1600, 660],
    title: "A breezy afternoon",
    desc: "Blip waves while flying a red kite over a meadow of daisies. Clouds drift past and a little windmill turns on the far hill.",
    theme: { ...theme, ...paint },
    duration: 12,
    still: 0,
  },
  () =>
    group([
      group(
        { scheme: "dark" },
        Array.from({ length: 34 }, (_, i) =>
          shape({
            key: i,
            geometry: circle(1 + (i % 3) * 0.6),
            at: [25 + ((i * 137) % 1540), 28 + ((i * 79) % 375)],
            fill: "#FFF4C6",
          }),
        ),
      ),
      group({ at: [946, 165], scheme: "light" }, [
        shape({ geometry: circle(48), fill: "#FFD04A" }),
        shape({
          geometry: around(12, moved(rect(6, 17, { radius: 3 }), [-3, 60])),
          fill: "#FFBC38",
          origin: "at",
          rotate: breeze.map((v) => v * 12),
        }),
      ]),
      shape({
        at: [946, 165],
        scheme: "dark",
        geometry: path.parse("M21 -44A49 49 0 1 0 48 9A40 40 0 0 1 21 -44Z"),
        fill: "#FFE8A3",
      }),
      (
        [
          [860, 230, 0.74],
          [1081, 111, 0.4],
          [1435, 268, 1.12],
          [999, 352, 0.42],
        ] as const
      ).map(([x, y, scale], i) =>
        group(
          {
            key: "cloud" + i,
            at: [x, y],
            origin: "at",
            motion: { scale, offset: breeze.map<Vec>((v) => [v * (i % 2 ? 17 : 27), 0]) },
          },
          shape({ geometry: cloud, fill: paint.cloud }),
        ),
      ),
      (
        [
          [1036, 217],
          [1054, 245],
          [1011, 267],
        ] as const
      ).map(([x, y], i) =>
        shape({
          key: "bird" + i,
          at: [x, y],
          geometry: path.parse("M-10 -3Q-3 -4 0 3Q4 -4 11 -5"),
          stroke: { paint: paint.cord, width: 2.7, cap: "round" },
          motion: { offset: breeze.map<Vec>((v) => [-v * 14, v * 6]) },
        }),
      ),
      shape({
        geometry: path.parse(
          "M0 459Q113 423 299 538Q510 631 790 466Q949 367 1126 467Q1304 514 1435 405Q1522 355 1600 377V660H0Z",
        ),
        fill: paint.haze,
      }),
      shape({
        geometry: path.parse("M0 505Q213 436 490 558T1100 513Q1430 366 1600 425V660H0Z"),
        fill: paint.ridge,
      }),
      group({ at: [1330, 419] }, [
        shape({ geometry: path.parse("M-15 0H15L24 77H-24Z"), fill: paint.petal }),
        shape({ geometry: path.parse("M-20 1L0 -21L20 1Z"), fill: theme.red }),
        shape({ geometry: rect(9, 16, { radius: 4 }), at: [-4, 54], fill: paint.bark }),
        group({ origin: "at", rotate: track(15).to(375, span(0, 12), { curve: ease.linear }) }, [
          shape({ geometry: around(4, path.parse("M-2 0H2L9 53H-2Z")), fill: paint.bark }),
          shape({ geometry: circle(5), fill: theme.orange }),
        ]),
      ]),
      shape({
        geometry: path.parse(
          "M0 501Q167 504 389 577Q581 615 774 544Q1043 464 1202 502Q1452 395 1600 480V660H0Z",
        ),
        fill: paint.field,
      }),
      trees.map(([x, y, scale], i) =>
        group({ key: "tree" + i, at: [x, y], origin: "at", motion: { scale } }, [
          shape({ geometry: ellipse(33, 62), at: [0, -81], fill: i % 2 ? paint.pine : paint.leaf }),
          shape({
            geometry: path.parse("M0 0V-107M0 -54L-16 -71M0 -75L13 -89"),
            stroke: { paint: paint.bark, width: 4, cap: "round" },
          }),
        ]),
      ),
      shape({
        geometry: path.parse(
          "M0 547C233 523 318 657 592 601S980 459 1215 510S1435 570 1600 538V660H0Z",
        ),
        fill: paint.grass,
      }),
      Array.from({ length: 55 }, (_, i) =>
        shape({
          key: "grass" + i,
          geometry: path.parse("M-5 -5L-2 0M2 0L6 -8"),
          at: [
            14 + ((i * 601) % 1570),
            625 + ((i * 13) % 29) - 85 * Math.exp(-(((((i * 601) % 1570) - 1050) / 260) ** 2)),
          ],
          stroke: { paint: paint.blade, width: 2.8, cap: "round" },
        }),
      ),
      flowers.map(([x, y, scale], i) =>
        group(
          {
            key: "flower" + i,
            at: [x, y],
            origin: "at",
            motion: { scale },
            rotate: breeze.map((v) => v * 9 + (i % 3) * 8 - 8),
          },
          [
            shape({ geometry: line([0, 0], [0, -19]), stroke: { paint: paint.pine, width: 2.5 } }),
            shape({
              geometry: around(6, moved(ellipse(3.5, 6), [0, 6])),
              at: [0, -20],
              fill: paint.petal,
            }),
            shape({ geometry: circle(4.2), at: [0, -20], fill: "#FFA738" }),
          ],
        ),
      ),
      shape({ geometry: ellipse(92, 11), at: [1051, 507], fill: paint.shade }),
      group({ at: [997, 476], origin: "at", rotate: breeze.map((v) => v * 10) }, [
        shape({
          geometry: path.parse("M0 0C-31 5 -45 -23 -76 -12L-63 -3L-70 8Q-50 3 -30 15Q-16 23 0 12Z"),
          fill: "#C13330",
        }),
        shape({
          geometry: path.parse("M0 0C-40 6 -46 -40 -95 -27L-82 -17L-89 -4C-50 -12 -45 24 0 14Z"),
          fill: "#FA543B",
        }),
        shape({
          geometry: path.parse("M-79 -23Q-53 -24 -33 -5"),
          stroke: { paint: "#FF9971", width: 4, cap: "round" },
        }),
      ]),
      group(
        {
          at: [981, 462],
          origin: "at",
          rotate: track(0)
            .to(55, span(5.3, 0.45), { curve: ease.out })
            .to(30, span(5.8, 0.23))
            .to(62, span(6.03, 0.23))
            .to(30, span(6.26, 0.23))
            .to(62, span(6.49, 0.23))
            .to(0, span(6.8, 0.45), { curve: ease.inOut }),
        },
        [
          shape({ geometry: ellipse(24, 13), at: [-4, -4], fill: BLIP.belly }),
          shape({ geometry: ellipse(23, 12), at: [-5, -7], fill: BLIP.yellow }),
        ],
      ),
      group({ at: [1136, 443], origin: "at", rotate: breeze.map((v) => 4 * v) }, [
        shape({
          geometry: path.parse("M0 0Q101 -75 117 -228"),
          stroke: { paint: paint.cord, width: 2.5 },
        }),
        group({ at: [117, -228], origin: "at", rotate: breeze.map((v) => v * 9 + 17) }, [
          shape({
            geometry: path.parse("M0 0C-12 78 -123 19 -128 107"),
            stroke: { paint: paint.cord, width: 2 },
          }),
          (
            [
              [-12, 26, 32],
              [-56, 45, 70],
              [-103, 62, 45],
              [-126, 93, 12],
            ] as const
          ).map(([x, y, r], i) =>
            shape({
              key: "bow" + i,
              at: [x, y],
              origin: "at",
              rotate: r,
              geometry: path.parse("M-12 -7L12 7V-7L-12 7Z"),
              fill: i % 2 ? theme.red : "#FFB829",
            }),
          ),
          shape({ geometry: path.parse("M0 0L-68 -86L0 -144L68 -86Z"), fill: theme.red }),
          shape({ geometry: path.parse("M0 0V-86H68ZM0 -144V-86H-68Z"), fill: "#FF9471" }),
          shape({
            geometry: path.parse("M0 0V-144M-68 -86H68"),
            stroke: { paint: "#FFF4DA", width: 2 },
          }),
        ]),
      ]),
      pivot(
        { around: GROUND, at: [1050, 505], motion: { scale: 1.1 } },
        group([
          blip({
            blinks: [1.6, 5.8, 6.14, 10.5],
            look: track<Vec>([3, -3]).to([0, 0], span(5.2, 0.3)).to([3, -3], span(7, 0.3)),
            bulb: track(0).to(5, span(0, 3)).to(-5, span(3, 5)).to(0, span(8, 4)),
            feet: {},
          }),
          shape({
            geometry: path.parse(
              "M39 143Q100 158 169 143Q167 156 155 160Q102 170 53 160Q42 156 39 143Z",
            ),
            fill: "#C13330",
          }),
          shape({
            geometry: path.parse("M39 140Q101 154 169 140L168 149Q104 164 40 149Z"),
            fill: "#FA543B",
          }),
          group({ at: [176, 115], origin: "at", rotate: 37 }, [
            shape({ geometry: rect(11, 37, { radius: 4 }), at: [-6, -14], fill: "#814426" }),
            shape({ geometry: rect(18, 16, { radius: 3 }), at: [-9, -14], fill: "#FFF2CF" }),
            shape({
              geometry: path.parse("M-10 -14H10M-10 2H10"),
              stroke: { paint: "#B95C2D", width: 5, cap: "round" },
            }),
          ]),
          shape({ geometry: ellipse(16, 13), at: [171, 124], fill: BLIP.belly }),
          shape({ geometry: ellipse(15, 11), at: [172, 121], fill: BLIP.yellow }),
          shape({ geometry: ellipse(5, 2.5), at: [174, 115], fill: "#FFE882" }),
        ]),
      ),
    ]),
);
