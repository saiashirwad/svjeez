import { blip, pivot } from "../blip";
import { brace, tex } from "@svjeez/math";
import {
  circle,
  ease,
  group,
  line,
  moved,
  path,
  rect,
  sampled,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { C, caption } from "./kit";

export const springDuration = 4.6;
const AMP = 110;
const REST = 400;
const BOB = 300;
const RUN = span(1.35, springDuration - 1.9);
const spring = (t: number) => AMP * Math.exp(-2.4 * t) * Math.cos(2 * Math.PI * 1.9 * t);
const point = (t: number): Vec => [450 + (700 * t) / RUN.duration, REST + spring(t)];
const curve = Array.from({ length: 160 }, (_, i) => point(((i + 1) * RUN.duration) / 160)).reduce(
  (d, p) => d.lineTo(p),
  path().moveTo(point(0)),
);
const formula = String.raw`x(t) = A\,\cssId{decay}{e^{-\gamma t}}\,\cssId{wobble}{\cos(\omega t)}`;
const dec = tex.measure(formula, { size: 46, anchor: "center" });
const dampingBox = dec.part("decay");
const moving = track(0).to(1, RUN, { curve: ease.linear });
const travel = sampled(point, RUN, { step: 1 / 60 });

export const springShot: SceneElement = group([
  tex({
    source: formula,
    size: 46,
    at: [640, 76],
    anchor: "top",
    fill: C.text,
    draw: track(0).to(1, span(0.25, 0.9), { curve: ease.inOut }),
  }),
  shape({
    geometry: brace(dampingBox.width, { height: 10 }),
    at: [640 - dampingBox.width / 2, 143],
    stroke: { paint: C.accent, width: 1.5 },
    opacity: track(0).to(1, span(1.15, 0.4)),
  }),
  text(
    {
      font: "mono",
      size: 15,
      at: [640, 168],
      anchor: "baseline",
      fill: C.accent,
      opacity: track(0).to(1, span(1.15, 0.4)),
    },
    "damping",
  ),
  shape({ geometry: line([260, 230], [340, 230]), stroke: { paint: C.muted, width: 2 } }),
  shape({
    geometry: line([0, 0], [0, 1]),
    at: [BOB, 230],
    origin: "at",
    scale: travel.map(([, y]) => [1, y - 230]),
    stroke: { paint: C.muted, width: 2 },
  }),
  pivot(
    {
      around: [104, 38],
      at: [BOB, REST],
      motion: { scale: 0.55, offset: travel.map(([, y]) => [0, y - REST]) },
    },
    blip({ blinks: [2.95] }),
  ),
  shape({
    geometry: line([450, REST], [1150, REST]),
    stroke: { paint: C.soft, width: 1, dash: [3, 5] },
  }),
  group(
    { clip: moving.map((f) => moved(rect(700 * f, 300), [450, 250])) },
    shape({ geometry: curve, stroke: { paint: C.accent, width: 2.5, cap: "round" } }),
  ),
  shape({ geometry: circle(6), at: travel, fill: C.accent }),
  caption(
    "sampled(spring, span)",
    "One equation moves Blip and traces the curve",
    "@svjeez/math · svjeez",
  ),
]);
