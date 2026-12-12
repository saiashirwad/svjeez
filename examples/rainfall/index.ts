import {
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
  text,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { round, t } from "../meadow.ts";
import { required } from "../required.ts";

const rain = [3, 7, 4, 9, 2, 6, 1];
const days = ["M", "T", "W", "T", "F", "S", "S"];
const width = 3;
const x = (i: number) => 69 + 77 * i;
const ink = "#302348",
  berry = "#A83257";
const label = { anchor: "center", fill: ink, weight: 900, size: 26 } as const;
const duration = (rain.length - width + 1) * 1.8;
let total = rain.slice(0, width).reduce((sum, n) => sum + n, 0);
let windowAt = track<Vec>([x(0) - 37, 141]);
let readout = track(total + " mm"),
  math = track(rain.slice(0, width).join(" + "));
for (let i = width; i < rain.length; i++) {
  const leaving = required(rain[i - width]),
    arriving = required(rain[i]);
  const start = (i - width + 1) * 1.8 - 0.6;
  windowAt = windowAt.to([x(i - width + 1) - 37, 141], span(start, 0.6), { curve: ease.inOut });
  math = math.set(total + " – " + leaving + " + " + arriving, span(start + 0.6));
  total += arriving - leaving;
  readout = readout.set(total + " mm", span(start + 0.6));
}
export default scene(
  {
    title: "A sliding window of rain",
    desc: "Measure three days of rainfall at a time. Subtract the day that leaves the window and add the one that enters. The jars, arithmetic and running total share the same seven readings.",
    size: [600, 450],
    duration,
    still: 4.45,
    theme: t,
    fonts: { sans: round },
  },
  () => [
    shape({
      geometry: rect(600, 450),
      fill: linear({ from: [0, 0], to: [0, 450], stops: ["#FBC6CE", "#FFF0BD"] }),
    }),
    text({ ...label, at: [38, 51], anchor: "left", size: 34 }, "Three days of rain"),
    group(
      {
        motion: {
          opacity: track(0)
            .to(1, span(0, 0.32))
            .to(0, span(duration - 0.4, 0.4)),
        },
      },
      [
        shape({
          geometry: rect(width * 77 - 3, 211, { radius: 24 }),
          at: windowAt,
          fill: "#FFF9E2",
          stroke: { paint: berry, width: 5 },
        }),
        text({ ...label, at: [39, 103], anchor: "left", size: 34, fill: berry }, math),
        text({ ...label, at: [239, 102], size: 32 }, "="),
        text({ ...label, at: [338, 102], size: 38 }, readout),
      ],
    ),
    group({ at: [512, 55] }, [
      shape({
        geometry: path.parse(
          "M-42 29A21 21 0 0 1 -43 -13A32 32 0 0 1 18 -20A22 22 0 0 1 48 0A15 15 0 0 1 47 29Z",
        ),
        fill: "#FFFEF6",
        stroke: { paint: ink, width: 3 },
      }),
      [-17, 17].map((a) => shape({ geometry: ellipse(3.6, 5), at: [a, 3], fill: ink })),
      shape({
        geometry: path.parse("M-6 7Q0 14 6 7"),
        stroke: { paint: ink, width: 3, cap: "round" },
      }),
      [-26, 0, 26].map((a, i) =>
        shape({
          geometry: line([0, 0], [-4, 9]),
          stroke: { paint: "#206AB0", width: 6, cap: "round" },
          at: track<Vec>([a, 40]).to([a - 5, 63], span(i * 0.12, duration - 0.35)),
          opacity: track(0)
            .to(1, span(i * 0.12, 0.4))
            .to(0, span(duration - 0.45, 0.42)),
        }),
      ),
    ]),
    rain.map((n, i) =>
      group({ at: [x(i), 299] }, [
        shape({
          geometry: rect(51, 107, { radius: 11 }),
          at: [-25.5, -107],
          fill: "#FFFCF4",
          stroke: { paint: ink, width: 3.5 },
        }),
        shape({
          geometry: rect(44, n * 10, { radius: 6 }),
          at: [-22, -n * 10 - 4],
          fill: "#62C8EE",
        }),
        shape({
          geometry: rect(58, 9, { radius: 4 }),
          at: [-29, -110],
          fill: "#FCFAF3",
          stroke: { paint: ink, width: 3 },
        }),
        [1, 2, 3, 4].map((j) =>
          shape({
            geometry: line([-23, -20 * j], [-13, -20 * j]),
            stroke: { paint: ink, width: 2 },
          }),
        ),
        text({ ...label, at: [0, -133] }, String(n)),
        text({ ...label, at: [0, 29], size: 23 }, required(days[i])),
      ]),
    ),
    text({ ...label, at: [300, 403], size: 27 }, "Drop one day. Add the next."),
  ],
);
