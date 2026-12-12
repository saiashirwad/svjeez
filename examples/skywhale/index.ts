import {
  circle,
  ease,
  ellipse,
  group,
  line,
  linear,
  path,
  rect,
  scene,
  shape,
  span,
  track,
} from "svjeez";
import type { Vec } from "svjeez";

const sky = linear({ from: [0, 0], to: [0, 360], stops: ["#878AEA", "#E6BCF9", "#FFCEAB"] });
const cloud = path.parse(
  "M-90 0C-107 -26 -80 -43 -59 -38C-54 -78 1 -96 21 -51C45 -61 61 -49 62 -30Q90 -31 92 0Z",
);
const drift = track(0)
  .to(1, span(0, 2), { curve: ease.inOut })
  .to(-1, span(2, 4), { curve: ease.inOut })
  .to(0, span(6, 2), { curve: ease.inOut });
const flap = track(-12)
  .to(15, span(0, 2), { curve: ease.inOut })
  .to(-12, span(2, 2), { curve: ease.inOut })
  .loop(4);
const ink = "#252754";
const white = "#FFFAEC";
const blue = "#395CC3";
const rope = { paint: ink, width: 2.5 } as const;

export default scene(
  {
    size: [480, 360],
    title: "The cloud ferry",
    duration: 8,
    still: 1,
    desc: "A blue whale swims through sherbet skies, carrying a white rabbit in a striped balloon basket. Its tail and flipper beat in time.",
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: sky }),
      shape({ geometry: circle(58), at: [364, 82], fill: "#FFE6A4" }),
      (
        [
          [93, 79, 0.55],
          [408, 121, 0.46],
          [65, 241, 0.91],
          [400, 274, 0.78],
          [123, 380, 1.48],
          [336, 386, 1.7],
        ] as const
      ).map(([x, y, s], i) =>
        group(
          {
            key: i,
            at: [x, y],
            origin: "at",
            motion: { scale: s, offset: drift.map<Vec>((v) => [v * 16 * s, 0]) },
          },
          [
            shape({ geometry: cloud, fill: i < 4 ? "#FFE7F5" : "#FFF7E8" }),
            i < 4 &&
              shape({
                geometry: rect(194, 9, { radius: 4 }),
                at: [-97, -5],
                fill: i < 4 ? "#FFE7F5" : "#FFF7E8",
              }),
          ],
        ),
      ),
      (
        [
          [51, 144],
          [156, 53],
          [257, 36],
          [420, 193],
          [132, 272],
          [340, 246],
          [376, 278],
          [90, 285],
        ] as const
      ).map(([x, y], i) =>
        shape({
          key: "shine" + i,
          geometry: path.parse("M0 -10Q1 0 8 0Q1 1 0 10Q-1 1 -8 0Q-1 0 0 -10"),
          at: [x, y],
          origin: "at",
          motion: { scale: flap.map((v) => 0.8 + v * (i % 2 ? 0.026 : -0.026)) },
          fill: white,
        }),
      ),
      group({ at: [238, 149], motion: { offset: drift.map<Vec>((v) => [v * 9, -v * 16]) } }, [
        group({ at: [-11, 31], origin: "at", rotate: drift.map((v) => -7 * v) }, [
          ...[-1, 1].map((i) =>
            shape({ key: "rope" + i, geometry: line([i * 66, -29], [i * 24, 103]), stroke: rope }),
          ),
          shape({ geometry: path.parse("M-55 2Q0 63 55 2"), stroke: rope }),
          [-1, 1].map((i) =>
            group(
              {
                key: "ear" + i,
                at: [i * 8, 76],
                origin: "at",
                rotate: flap.map((v) => v * 0.5 + i * 13),
              },
              [
                shape({ geometry: ellipse(6, 16), at: [0, -12], fill: white }),
                shape({ geometry: ellipse(2.6, 10), at: [0, -14], fill: "#FFA193" }),
              ],
            ),
          ),
          shape({ geometry: ellipse(20, 17), at: [0, 85], fill: white }),
          [-8, 8].map((x) =>
            shape({ key: "eye" + x, geometry: circle(2.4), at: [x, 84], fill: ink }),
          ),
          shape({ geometry: ellipse(2.6, 2), at: [0, 88], fill: "#F87872" }),
          shape({ geometry: path.parse("M-29 95H29L24 125Q0 136 -24 125Z"), fill: "#CD583F" }),
          [-1, 0, 1].map((i) =>
            shape({
              key: "panel" + i,
              geometry: rect(8, 24, { radius: 3 }),
              at: [i * 15 - 4, 102],
              fill: "#FFAE51",
            }),
          ),
          shape({ geometry: rect(66, 10, { radius: 5 }), at: [-33, 94], fill: "#FF8146" }),
          [-11, 11].map((x) =>
            shape({ key: "paw" + x, geometry: circle(5), at: [x, 95], fill: white }),
          ),
        ]),
        group({ at: [98, -6], origin: "at", rotate: flap }, [
          shape({
            geometry: path.parse(
              "M-30 13Q25 -6 41 -44C20 -48 11 -68 19 -95Q50 -86 54 -60Q67 -82 94 -74Q88 -45 59 -39Q48 14 -30 30Z",
            ),
            fill: blue,
          }),
          shape({
            geometry: path.parse(
              "M42 -46Q20 -58 19 -95Q29 -69 46 -57M56 -50Q68 -75 94 -74Q69 -61 56 -50",
            ),
            fill: "#6988E5",
          }),
        ]),
        shape({
          geometry: path.parse(
            "M-142 3C-142 -77 -52 -92 14 -60C76 -30 83 5 127 -12Q91 46 -40 58Q-142 55 -142 3Z",
          ),
          fill: blue,
        }),
        shape({
          geometry: path.parse(
            "M-142 3Q-135 16 -99 14C-49 11 -49 48 78 30Q11 70 -76 55Q-137 45 -142 3Z",
          ),
          fill: "#C5EBEF",
        }),
        [-110, -94, -78, -62].map((x, i) =>
          shape({
            key: "pleat" + i,
            geometry: path.parse("M0 0Q3 15 20 23"),
            at: [x, 20 + i * 3],
            stroke: { paint: "#7CB5D1", width: 2.7, cap: "round" },
          }),
        ),
        shape({
          geometry: path.parse("M-141 3Q-129 18 -99 14"),
          stroke: { paint: ink, width: 4, cap: "round" },
        }),
        shape({ geometry: circle(9), at: [-81, -12], fill: ink }),
        shape({ geometry: circle(3), at: [-84, -15], fill: white }),
        shape({ geometry: ellipse(11, 5), at: [-64, 2], fill: "#FF9FA3" }),
        [0, 1, 2, 3, 4].map((i) =>
          shape({
            key: "spot" + i,
            geometry: ellipse(6, 4),
            at: [i * 16 - 29, -49 + i * 6 + (i % 2) * 6],
            fill: "#729AEF",
          }),
        ),
        group({ at: [-18, 8], origin: "at", rotate: flap.map((v) => -v * 1.4) }, [
          shape({ geometry: path.parse("M-7 0Q14 58 76 49Q64 -2 10 -8Z"), fill: "#25489E" }),
          shape({ geometry: path.parse("M-7 0Q17 43 76 49Q64 -2 10 -8Z"), fill: "#527DE1" }),
        ]),
        group(
          {
            at: [-53, -69],
            origin: "at",
            motion: { scale: flap.map<Vec>((v) => [1, 1 + v * 0.018]) },
          },
          [
            shape({
              geometry: path.parse(
                "M-4 0Q-8 -26 -26 -19C-48 -12 -39 -42 -19 -35Q-7 -31 -1 -16Q6 -42 21 -42C42 -42 37 -19 22 -25Q9 -31 4 0Z",
              ),
              fill: "#95F3FF",
            }),
            shape({ geometry: circle(4), at: [-14, -42], fill: white }),
            shape({ geometry: circle(3), at: [35, -17], fill: white }),
          ],
        ),
      ]),
    ]),
);
