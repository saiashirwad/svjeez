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
  track,
} from "svjeez";
import type { Vec } from "svjeez";

const ink = "#472E3D";
const cream = "#FFF1C5";
const roof = "#D34536";
const moss = "#286F5F";
const stride = track(0)
  .to(1, span(0, 1), { curve: ease.inOut })
  .to(0, span(1, 1), { curve: ease.inOut })
  .loop(2);
const stems = [
  [28, 261, 1.15],
  [79, 235, 0.72],
  [412, 197, 0.85],
  [450, 255, 1.15],
] as const;
const smoke = track(0).to(1, span(0, 0.45)).to(0, span(1, 0.95)).loop(2);
const puff = track(0).to(1, span(0, 1.95), { curve: ease.linear }).to(0, span(1.95, 0.05)).loop(2);
const eyes = track<Vec>([1, 1]).to([1, 0.1], span(2.7, 0.08)).to([1, 1], span(2.88, 0.1));

export default scene(
  {
    size: [480, 360],
    title: "Snail mail",
    duration: 6,
    still: 1,
    desc: "A snail carries a little red-roofed post office through a meadow. Its chimney puffs as a letter wiggles in the mail slot.",
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: "#FFDBAA" }),
      shape({ geometry: circle(84), at: [239, 142], fill: "#FFF0C4" }),
      shape({ geometry: path.parse("M0 212Q80 179 180 240T480 189V360H0Z"), fill: "#EEAF75" }),
      shape({ geometry: path.parse("M0 243Q145 211 252 253T480 225V360H0Z"), fill: "#BBC976" }),
      stems.map(([x, y, s], i) =>
        group(
          {
            key: i,
            at: [x, y],
            origin: "at",
            motion: { scale: s },
            rotate: stride.map((v) => v * 6 - 3),
          },
          [
            shape({
              geometry: path.parse("M0 80Q-18 -50 0 -104"),
              stroke: { paint: moss, width: 4, cap: "round" },
            }),
            shape({
              geometry: path.parse(
                "M-8 -19Q-36 -23 -34 -58Q-4 -54 -8 -19M-9 -46Q-8 -71 19 -75Q19 -50 -9 -46",
              ),
              fill: moss,
            }),
            shape({
              geometry: around(7, moved(ellipse(9, 16), [0, 13])),
              at: [0, -103],
              fill: i % 2 ? cream : "#FF7852",
            }),
            shape({ geometry: circle(11), at: [0, -103], fill: i % 2 ? "#F4AB26" : cream }),
          ],
        ),
      ),
      shape({ geometry: path.parse("M0 283C115 243 298 291 480 246V360H0Z"), fill: "#74A75F" }),
      shape({ geometry: ellipse(166, 13), at: [241, 297], fill: "#488659" }),
      group(
        {
          at: [235, 292],
          origin: "at",
          motion: { scale: stride.map<Vec>((v) => [1 - 0.045 * v, 1 + 0.05 * v]) },
        },
        [
          shape({
            geometry: path.parse(
              "M-157 -10Q-75 -39 13 -45Q72 -46 70 -89C68 -152 158 -157 151 -75Q147 3 80 5H-135Q-165 5 -157 -10Z",
            ),
            fill: "#FFB830",
          }),
          shape({
            geometry: path.parse("M-144 -3Q48 -2 91 -12T151 -81Q149 6 81 6H-133Z"),
            fill: "#E5862C",
          }),
          [92, 132].map((x, i) =>
            group(
              {
                key: i,
                at: [x, -113],
                origin: "at",
                rotate: stride.map((v) => v * 8 + (i ? 14 : -22)),
              },
              [
                shape({
                  geometry: line([0, 0], [0, -37]),
                  stroke: { paint: "#E98C28", width: 6, cap: "round" },
                }),
                shape({ geometry: circle(11), at: [0, -38], fill: "#FFB830" }),
                shape({
                  geometry: ellipse(5, 7),
                  at: [3, -38],
                  origin: "at",
                  motion: { scale: eyes },
                  fill: ink,
                }),
              ],
            ),
          ),
          shape({
            geometry: path.parse("M108 -105Q119 -91 130 -105"),
            stroke: { paint: ink, width: 4, cap: "round" },
          }),
          shape({ geometry: ellipse(10, 6), at: [94, -99], fill: "#F4744D" }),
        ],
      ),
      group(
        {
          at: [200, 266],
          origin: "at",
          rotate: stride.map((v) => v * 4 - 2),
          motion: { offset: stride.map<Vec>((v) => [0, -7 * v]) },
        },
        [
          shape({ geometry: circle(79), at: [0, -55], fill: "#BE5940" }),
          shape({
            geometry: path.parse(
              "M49 -16C-16 31 -99 -36 -50 -92S61 -75 32 -36Q10 -14 -11 -30T5 -60",
            ),
            stroke: { paint: "#F39251", width: 12, cap: "round" },
          }),
          shape({ geometry: rect(140, 82, { radius: 14 }), at: [-70, -152], fill: cream }),
          shape({ geometry: rect(24, 53), at: [35, -199], fill: "#964032" }),
          shape({ geometry: rect(32, 10, { radius: 3 }), at: [31, -206], fill: roof }),
          [0, 1].map((i) =>
            group(
              {
                key: "puff" + i,
                at: [47, -208],
                motion: {
                  offset: puff.map<Vec>((v) => [-v * 26 - i * 9, -v * 26 - i * 9]),
                  scale: puff.map((v) => 0.45 + (v + i) * 0.43),
                },
                opacity: smoke,
              },
              shape({ geometry: circle(10), fill: "#FFF9EB" }),
            ),
          ),
          shape({
            geometry: path.parse(
              "M-88 -146Q-30 -216 0 -215Q30 -216 88 -146Q86 -129 68 -136Q56 -119 38 -135Q25 -116 5 -135Q-9 -115 -28 -135Q-49 -118 -61 -135Q-84 -125 -88 -146Z",
            ),
            fill: roof,
          }),
          shape({
            geometry: path.parse("M-85 -146Q-30 -216 0 -215Q30 -216 85 -146Z"),
            fill: "#F66041",
          }),
          shape({ geometry: circle(15), at: [0, -172], fill: cream }),
          shape({
            geometry: path.parse("M-9 -177H9V-166H-9ZM-9 -177L0 -170L9 -177"),
            stroke: { paint: roof, width: 2, join: "round" },
          }),
          shape({
            geometry: rect(38, 55, { radius: [19, 19, 0, 0] }),
            at: [-51, -125],
            fill: moss,
          }),
          shape({ geometry: circle(3), at: [-22, -90], fill: "#FEC13D" }),
          group({ at: [28, -94], origin: "at", rotate: stride.map((v) => v * 13 - 10) }, [
            shape({
              geometry: rect(39, 25, { radius: 2 }),
              at: [-19, -23],
              fill: "#FFFFFF",
              stroke: { paint: "#C3673C", width: 2 },
            }),
            shape({
              geometry: path.parse("M-18 -22L0 -9L19 -22"),
              stroke: { paint: "#C3673C", width: 2 },
            }),
          ]),
          shape({ geometry: rect(56, 7, { radius: 3 }), at: [0, -96], fill: ink }),
          shape({ geometry: rect(151, 9, { radius: 4 }), at: [-75, -74], fill: "#823F31" }),
        ],
      ),
      Array.from({ length: 15 }, (_, i) =>
        shape({
          key: "grass" + i,
          at: [12 + i * 32, 315 + ((i * 17) % 39)],
          geometry: path.parse("M-6 -8L0 0L6 -10"),
          stroke: { paint: i % 3 ? moss : cream, width: 4, cap: "round" },
        }),
      ),
    ]),
);
