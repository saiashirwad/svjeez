import { chart, curve, line } from "@svjeez/charts";
import {
  circle,
  ease,
  enter,
  exit,
  group,
  scene,
  shape,
  span,
  text,
  timeline,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { mono, theme } from "../../../examples/theme";
import { chrome } from "./kit";

const SIZE: Vec = [504, 340];

const t = timeline({ axes: 0.8, linux: 1.2, macos: 1.2, windows: 1.2, rest: 4.6 });

/** Build minutes from v1 to v8. Each line draws in the stage that has its name. */
const builds = [
  {
    name: "linux",
    color: theme.green,
    curve: curve.monotone,
    dots: true,
    minutes: [6.2, 5.8, 5.9, 5.1, 4.6, 4.4, 3.9, 3.6],
  },
  {
    name: "macos",
    color: theme.blue,
    curve: curve.linear,
    dots: true,
    minutes: [8.4, 8.1, 7.2, 7.4, 6.5, 6.1, 5.8, 5.2],
  },
  {
    name: "windows",
    color: theme.orange,
    curve: curve.step,
    dots: false,
    minutes: [11.2, 11.2, 9.6, 9.6, 9.6, 8.1, 8.1, 7.4],
  },
] as const;

export default scene(
  {
    size: SIZE,
    timeline: t,
    title: "Line chart",
    desc: "Build minutes over eight releases. A green monotone line for linux draws first, then a blue straight-segment line for macos, then an orange step line for windows, and each writes its name past its last point. All three fall release by release.",
    theme,
    still: t.rest.at(-1),
  },
  () =>
    group([
      chrome(SIZE, "lines.ts"),
      group({ motion: exit(t.rest.at(-0.5)) }, [
        chart({
          at: [64, 68],
          size: [344, 188],
          font: mono,
          textSize: 10,
          axis: theme.border,
          label: theme.border,
          grid: {},
          x: { kind: "linear", domain: [1, 8], ticks: 7, format: (v) => `v${v}` },
          y: { domain: [0, 12], ticks: 4, format: (m) => `${m}m` },
          axesIn: t.axes.at(0.2, 0.5),
          series: builds.map(({ name, color, curve, minutes }) =>
            line(
              minutes.map((m, i) => [i + 1, m] as const),
              { name, color, curve, draw: track(0).to(1, t[name], { curve: ease.linear }) },
            ),
          ),
          // line() has dots and a label of its own, but both show before the line gets to them, and its dots have no ring.
          children: (plot) =>
            builds.map(({ name, color, dots, minutes }) => [
              dots &&
                minutes.map((m, i) =>
                  shape({
                    geometry: circle(3),
                    at: [plot.x(i + 1), plot.y(m)],
                    fill: color,
                    stroke: { paint: theme.background, width: 2 },
                    scale: track(0).to(1, t[name].at((i / 7) * t[name].duration, 0.3), {
                      curve: ease.pop,
                    }),
                  }),
                ),
              text(
                {
                  font: mono,
                  size: 10,
                  at: [plot.x(8) + 11, plot.y(minutes[7])],
                  anchor: "left",
                  fill: color,
                  motion: enter(span(t[name].end, 0.4), { from: { offset: [-8, 0] } }),
                },
                name,
              ),
            ]),
        }),
        text(
          {
            font: mono,
            size: 11,
            at: [SIZE[0] / 2, SIZE[1] - 26],
            anchor: "baseline",
            fill: theme.border,
            motion: enter(t.rest.at(0.4, 0.6), { from: { offset: [0, 6] } }),
          },
          "curve.monotone, curve.linear, curve.step",
        ),
      ]),
    ]),
);
