import { casual, handwrite } from "@svjeez/fonts/handwriting";
import { brush } from "svjeez/draw";
import { ease, group, path, shape, span, spline, track } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { blip, jumps, pivot, GROUND } from "../blip";
import { C, caption } from "./kit";

export const handDuration = 5.3770515749;
const WRITTEN = "Write anything.";
const handwriting = await casual();
const pen = handwrite(handwriting, WRITTEN, {
  width: 1020,
  y: 360,
  from: 0.35,
  size: 150,
  speed: 1500,
});
const inked = 3.5770515749;
const windField = (x: number, y: number): Vec => [
  1,
  0.45 * Math.sin(x / 140 + y / 90) - 0.25 * Math.cos(y / 60),
];
const seeds: Array<Vec> = Array.from({ length: 32 }, (_, i) => [
  -(i % 8) * 44,
  40 + Math.floor(i / 8) * 90,
]);
const lines = seeds.map((seed) => {
  const out: Array<Vec> = [seed];
  let [x, y] = seed;
  for (let j = 0; j < 90; j++) {
    const [u, v] = windField(x, y);
    const m = Math.hypot(u, v);
    x += (u / m) * 8;
    y += (v / m) * 8;
    out.push([x, y]);
  }
  return out;
});
const streamLines = lines.map((points, i) =>
  shape({
    key: `wind${i}`,
    geometry: spline(points),
    stroke: { paint: C.hairline, width: 1.2, cap: "round" },
    draw: track(0).to(1, span((i / (lines.length - 1)) * 1.6, 0.75), { curve: ease.inOut }),
  }),
);
const strokes = pen.strokes.map(({ d, at, duration }, i) =>
  shape({
    key: `letter${i}`,
    geometry: path.parse(d),
    stroke: { paint: C.text, width: 3.4, cap: "round", join: "round" },
    draw: track(0).to(1, span(at, duration), { curve: ease.linear }),
  }),
);
const SWASH: ReadonlyArray<Vec> = [
  [170, 452],
  [400, 438],
  [660, 450],
  [1030, 446],
];
const cheer = jumps([{ land: inked + 1.35, height: 40 }]);
const mascot = pivot(
  {
    at: [1105, 440],
    around: GROUND,
    motion: {
      scale: track(0).to(0.42, span(inked + 0.45, 0.45), { curve: ease.pop }),
      offset: track<Vec>([0, 0])
        .to([0, -40], span(inked + 0.45, 0.45), { curve: ease.out })
        .to([0, 0], span(inked + 0.9, 0.45), { curve: ease.in }),
    },
  },
  blip({
    blinks: [inked + 1.1],
    body: [{ offset: cheer.body }],
    stretch: cheer.stretch,
    bulb: cheer.bulb,
    look: track<Vec>([-6, -4]),
  }),
);

export const handShot: SceneElement = group([
  streamLines,
  group({ at: [110, 0] }, strokes),
  shape({
    geometry: brush(SWASH, [0, 5, 7, 0]),
    fill: C.accent,
    mask: shape({
      geometry: spline(SWASH),
      stroke: { paint: "#FFFFFF", width: 22, cap: "round" },
      draw: track(0).to(1, span(inked + 0.1, 0.5), { curve: ease.inOut }),
    }),
  }),
  mascot,
  caption(
    "handwrite(font, words)",
    "Trace the letters one stroke at a time",
    "@svjeez/fonts · svjeez/draw",
  ),
]);
