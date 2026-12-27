import { bars, chart, curve, line } from "@svjeez/charts";
import { ease, group, span, track } from "svjeez";
import type { SceneElement } from "svjeez";
import { mono, theme } from "../theme";
import { blip, jumps, pivot, GROUND } from "../blip";
import { C, caption } from "./kit";

export const dataDuration = 4.6;
const STARS = [42, 61, 55, 88, 120, 164, 230, 312];
const pairs = STARS.map((stars, i) => [`W${i + 1}`, stars] as const);
const WEEKS = pairs.map(([week]) => week);
const drawBars = track(0).to(1, span(0.5, 1.47));
const drawLine = track(0).to(1, span(1.97, 0.8), { curve: ease.linear });
const plot = chart({
  font: mono,
  textSize: 12,
  axis: theme.border,
  label: theme.muted,
  grid: {},
  at: [240, 150],
  size: [800, 330],
  x: { kind: "band", domain: WEEKS },
  y: { domain: [0, 400], ticks: 4 },
  series: [
    bars(pairs, { color: C.hairline, draw: drawBars, stagger: 0.46 }),
    line(pairs, {
      color: C.accent,
      curve: curve.monotone,
      draw: drawLine,
      dots: 0,
      label: "stars",
    }),
  ],
});
const perch = [968, 208] as const;
const cheer = jumps([{ land: 3.3, height: 70 }]);

export const dataShot: SceneElement = group([
  group({ opacity: track(0).to(1, span(0.15, 0.5), { curve: ease.out }) }, plot),
  pivot(
    {
      around: GROUND,
      at: perch,
      motion: { scale: track(0).to(0.4, span(2, 0.5), { curve: ease.pop }) },
    },
    blip({
      blinks: [2.87],
      body: [{ offset: cheer.body }],
      stretch: cheer.stretch,
      bulb: cheer.bulb,
    }),
  ),
  caption(
    "chart({ series: [bars(data), line(data)] })",
    "Weekly stars, shown twice",
    "@svjeez/charts",
  ),
]);
