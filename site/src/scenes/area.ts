import { required } from "../required.ts";
import { area, chart, curve } from "@svjeez/charts";
import {
  circle,
  ease,
  enter,
  exit,
  group,
  length,
  line,
  scene,
  shape,
  span,
  text,
  timeline,
  track,
} from "svjeez";
import { mono, theme } from "../../../examples/theme";
import { chrome } from "./kit";

const hours = [26, 28, 25, 27, 29, 26, 24, 15, 11, 9, 8, 7];
const points = hours.map((h, i) => [i + 1, h] as const);

const t = timeline({ axes: 0.8, wipe: 2.4, label: 0.4, ships: 0.6, rest: 3.8 });
const draw = track(0).to(1, t.wipe, { curve: ease.linear });

export default scene(
  {
    size: [504, 340],
    timeline: t,
    title: "Area chart",
    desc: "An orange area of median review hours wipes on from week 1 to week 12, its dots popping in as the line reaches them. A dashed line then marks week 8, where a review bot ships and the hours fall from about 26 to 7.",
    theme,
    still: t.rest.at(-1),
  },
  (canvas) => [
    chrome(canvas.size, "area.ts"),
    group({ motion: exit(t.rest.at(-0.5)) }, [
      chart({
        at: [64, 68],
        size: [372, 188],
        font: mono,
        textSize: 10,
        axis: theme.border,
        label: theme.border,
        grid: {},
        x: { kind: "linear", domain: [1, 12], ticks: 11 },
        y: { domain: [0, 30], ticks: 3, format: (h) => `${h}h` },
        axesIn: t.axes.at(0.2, 0.5),
        series: [area(points, { color: theme.orange, curve: curve.monotone, draw })],
        // area() has its own dots and label, but both show before the line gets there, and the dots have no ring.
        children: (plot) => {
          const dots = points.map(([week, h]) => [plot.x(week), plot.y(h)] as const);

          // The line draws at an even speed, so it takes longer over a steep week than a flat one.
          const legs = t.wipe.pace(dots.map((from, i) => length(line(from, dots[i + 1] ?? from))));

          return [
            dots.map((at, i) =>
              shape({
                geometry: circle(3),
                at,
                fill: theme.orange,
                stroke: { paint: theme.background, width: 2 },
                scale: track(0).to(1, span(required(legs[i]).start, 0.3), { curve: ease.pop }),
              }),
            ),
            text(
              {
                font: mono,
                size: 10,
                at: [plot.x(12) + 11, plot.y(7) + 3.5],
                fill: theme.orange,
                motion: enter(t.label, { from: { offset: [-8, 0] } }),
              },
              "median",
            ),
            group({ at: [plot.x(8), 0], motion: enter(t.ships, { from: { offset: [0, -6] } }) }, [
              shape({
                geometry: line([0, 0], [0, plot.size[1]]),
                stroke: { paint: theme.border, width: 1.5, dash: [4, 4] },
              }),
              text({ font: mono, size: 11, at: [8, 12], fill: theme.text }, "bot ships"),
            ]),
          ];
        },
      }),
      text(
        {
          font: mono,
          size: 11,
          at: [canvas.width / 2, canvas.height - 26],
          anchor: "baseline",
          fill: theme.border,
          motion: enter(t.ships.at(0.4, 0.6), { from: { offset: [0, 6] } }),
        },
        "area(points, { color: theme.orange, curve: curve.monotone, draw })",
      ),
    ]),
  ],
);
