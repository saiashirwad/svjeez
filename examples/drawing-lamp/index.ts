import { required } from "../required.ts";
/** A three-bone desk lamp keeps its head and light cone on a bouncing ball, drawn with rig(), brush and spline. */
import { circle, group, line, polygon, rect, sampled, scene, shape, span, spline } from "svjeez";
import { brush, limb, rig } from "svjeez/draw";
import type { Vec } from "svjeez";

const PERIOD = 6;
const FLOOR = 336;
const RADIUS = 14;
const ROOT: Vec = [110, 312];
const BONES = [125, 110, 85];

/** The ball at time t: rolls back and forth while it bounces three times per loop. */
const ballAt = (t: number): Vec => {
  const hop = ((3 * t) / PERIOD) % 1;

  return [
    440 + 110 * Math.sin((2 * Math.PI * t) / PERIOD),
    FLOOR - RADIUS - 110 * 4 * hop * (1 - hop),
  ];
};

/** Where the lamp tip hovers: above the ball, but moving only a share as far, so the arm stays calm. */
const tipAt = (t: number): Vec => {
  const [x, y] = ballAt(t);

  return [300 + (x - 440) * 0.35, 100 + (y - 300) * 0.25];
};

const lamp = limb.pose({ root: ROOT, bones: BONES, reach: tipAt, bend: 1 });

/** Distance from the real tip joint to the ball, for the light cone. */
const beam = (t: number): number => {
  const [x, y] = ballAt(t);
  const [tx, ty] = required(lamp(t).joints.at(-1));

  return Math.hypot(x - tx, y - ty);
};

const zigzag = (from: number, to: number, y: number): Array<Vec> =>
  Array.from({ length: 11 }, (_, i): Vec => [
    from + ((to - from) * i) / 10,
    y + (i === 0 || i === 10 ? 0 : i % 2 ? -5 : 5),
  ]);

const STEEL = "#3F4A5A";
const STEEL_LIGHT = "#6B7A8F";
const SAMPLING = { tolerance: 0.2, step: PERIOD / 96 };

export default scene(
  { size: [640, 400], duration: PERIOD, title: "Desk lamp tracking a bouncing ball" },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: "#1F2733" }),
      shape({ geometry: rect(640, 64), at: [0, FLOOR], fill: "#8A5A3B" }),
      shape({ geometry: rect(640, 6), at: [0, FLOOR], fill: "#A9744F" }),
      shape({
        geometry: spline(
          [
            [60, FLOOR],
            [78, 316],
            [142, 316],
            [160, FLOOR],
          ],
          { closed: true, tension: 0.2 },
        ),
        fill: "#2B3240",
      }),
      shape({
        geometry: rect(100, 8, { radius: 4 }),
        at: [60, 322],
        fill: STEEL,
      }),
      rig({
        root: ROOT,
        bones: BONES,
        reach: tipAt,
        aim: ballAt,
        when: span(0, PERIOD),
        bend: 1,
        tolerance: 0.2,
        step: PERIOD / 96,
        bone: (length, index) =>
          group([
            shape({
              geometry: brush(
                [
                  [0, 0],
                  [length, 0],
                ],
                index === 2 ? [7, 6] : [9, 7],
              ),
              fill: STEEL,
            }),
            index < 2 &&
              shape({
                geometry: line(...zigzag(18, length - 18, -9)),
                fill: undefined,
                stroke: { paint: STEEL_LIGHT, width: 1.5, join: "round" },
              }),
          ]),
        joint: (index) =>
          index < 3
            ? group([
                shape({ geometry: circle(index === 0 ? 11 : 8), fill: "#2B3240" }),
                shape({ geometry: circle(3.5), fill: "#E8B04B" }),
              ])
            : group([
                shape({
                  geometry: sampled(
                    (t) => {
                      const far = beam(t) - 22;

                      return polygon([16, -7], [far, -22], [far, 22], [16, 7]);
                    },
                    span(0, PERIOD),
                    SAMPLING,
                  ),
                  fill: "#FFE9A640",
                }),
                shape({
                  geometry: spline(
                    [
                      [-12, -9],
                      [18, -20],
                      [30, 0],
                      [18, 20],
                      [-12, 9],
                    ],
                    { closed: true, tension: 0.4 },
                  ),
                  fill: "#2B3240",
                }),
                shape({ geometry: circle(6), fill: "#FFF1C2", at: [27, 0] }),
                shape({ geometry: circle(4), fill: "#E8B04B" }),
              ]),
      }),
      shape({
        geometry: circle(RADIUS),
        at: sampled(ballAt, span(0, PERIOD), { tolerance: 0.2, step: PERIOD / 96 }),
        fill: "#E5584B",
      }),
    ]),
);
