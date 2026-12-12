import {
  around,
  circle,
  ease,
  ellipse,
  group,
  line,
  moved,
  path,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { meadow, t, round } from "../meadow.ts";
import { required } from "../required.ts";

const flowers = [2, 5, 8, 11, 14, 17, 23];
const target: number = 14;
const x = (i: number) => 63 + 79 * i;
const probes: Array<{ mid: number; value: number; low: number; high: number }> = [];
let low = 0,
  high = flowers.length - 1;
while (low <= high) {
  const mid = Math.floor((low + high) / 2),
    value = required(flowers[mid]);
  probes.push({ mid, value, low, high });
  if (value === target) {
    break;
  }
  if (value < target) {
    low = mid + 1;
  } else {
    high = mid - 1;
  }
}
const duration = 2 * probes.length + 1;
const brown = "#442538",
  gold = "#FFBD27";
const label = { anchor: "center", weight: 900, fill: t.ink, size: 31 } as const;
let flight = track<Vec>([-55, 160]),
  caption = track("Start in the middle.");
for (const [i, { mid, value }] of probes.entries()) {
  const start = i * 2;
  flight = flight
    .to([x(mid), 154], span(start, 0.72), { curve: ease.inOut })
    .to([x(mid), 167], span(start + 0.72, 0.32))
    .to([x(mid), 133], span(start + 1.6, 0.4));
  caption = caption.set(
    value === target
      ? i === 0
        ? "Found it in one stop!"
        : "Found it in " + (i + 1) + " stops!"
      : i === probes.length - 1
        ? "No matching flower."
        : value < target
          ? value + " is too small. Go right."
          : value + " is too big. Go left.",
    span(start + 0.8),
  );
}
flight = flight.to([660, 120], span(duration - 0.85, 0.8));
let flap = track(23);
for (let i = 0; i < duration * 4; i++) {
  flap = flap.to(63, span(i / 4, 0.125)).to(23, span(i / 4 + 0.125, 0.125));
}
export default scene(
  {
    title: "Binary search by bee",
    desc: "Seven flowers grow in order. Each time the bee lands, the comparison rules out half the remaining flowers. Change the target in the source to plot a new flight.",
    size: [600, 450],
    duration,
    still: Math.min(2.98, duration - 1.6),
    theme: t,
    fonts: { sans: round },
  },
  () => [
    meadow("sky", duration),
    text({ ...label, at: [300, 58], size: 37 }, "Find flower " + target),
    flowers.map((n, i) => {
      let opacity = track(1);
      for (const [j, p] of probes.entries()) {
        if (
          i >= p.low &&
          i <= p.high &&
          p.value !== target &&
          (p.value < target ? i <= p.mid : i >= p.mid)
        ) {
          opacity = opacity.to(0.29, span(j * 2 + 1.08, 0.4)).to(1, span(duration - 0.5, 0.5));
        }
      }
      return group({ at: [x(i), 248], opacity }, [
        shape({
          geometry: line([0, 0], [0, 89]),
          stroke: { paint: "#21764E", width: 7, cap: "round" },
        }),
        shape({
          geometry: path.parse("M0 82Q-28 81 -29 55Q-2 55 0 82M0 69Q25 67 27 45Q0 44 0 69"),
          fill: "#248354",
        }),
        shape({ geometry: around(9, moved(ellipse(10, 16), [0, 23])), fill: "#FFFDF0" }),
        shape({ geometry: circle(24), fill: gold }),
        text({ ...label, fill: brown, at: [0, 0], size: 25 }, String(n)),
      ]);
    }),
    group({ at: flight, rotate: track(0).to(-9, span(0.1, 0.4)).to(0, span(0.5, 0.3)) }, [
      shape({ geometry: line([-42, 3], [-28, -2], [-28, 8]), fill: brown }),
      [-1, 1].map((d) =>
        group({ at: [-10, -16], scale: [d, 1] }, [
          group({ rotate: flap }, [
            shape({
              geometry: ellipse(12, 22),
              at: [0, -15],
              fill: "#FFFDF2",
              stroke: { paint: brown, width: 3 },
            }),
          ]),
        ]),
      ),
      shape({ geometry: ellipse(33, 24), fill: gold, stroke: { paint: brown, width: 4 } }),
      shape({
        geometry: path.parse("M-20 -18Q-29 0 -20 18M-5 -22Q-13 0 -5 22"),
        stroke: { paint: brown, width: 8 },
      }),
      shape({ geometry: circle(4), at: [20, -4], fill: brown }),
      shape({ geometry: ellipse(6, 4), at: [12, 5], fill: "#FF7056" }),
    ]),
    text({ ...label, at: [300, 393] }, caption.set("Start in the middle.", span(duration - 0.35))),
  ],
);
