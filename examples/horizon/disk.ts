import {
  circle,
  ease,
  exit,
  group,
  linear,
  mix,
  polar,
  radial,
  random,
  rect,
  shape,
  span,
  track,
} from "svjeez";
import type { Hex } from "svjeez";
import { required } from "../required.ts";
import { TILT, WHITE, t } from "./kit";

const INNER = 78;
const RIM = 330;

const HEAT: ReadonlyArray<readonly [out: number, hue: Hex]> = [
  [0, "#FFFBEA"],
  [0.15, "#FFE3A3"],
  [0.35, "#FFB25C"],
  [0.6, "#FF6A3D"],
  [0.8, "#C72E4F"],
  [1, "#4B1638"],
];

/** The disk's color, from white hot at its inner edge (0) to dull at its rim (1). */
const heat = (out: number) => {
  const next = Math.max(
    1,
    HEAT.findIndex(([at]) => at >= out),
  );
  const [from, hotter] = required(HEAT[next - 1]);
  const [to, cooler] = required(HEAT[next]);

  return mix(hotter, cooler, (out - from) / (to - from));
};

/** The side turning toward us is brighter, so everything in the disk's plane fades from left to right. */
const doppler = linear({ stops: ["#FFFFFF", "#FFFFFFB8", "#FFFFFF4A"] });

const drain = t.collapse.at(0, 0.9);
const swallow = exit(drain, { to: { scale: 0.25, rotate: 160 }, curve: ease.in });

const rand = random(7);

const rings = Array.from({ length: 22 }, (_, i) => {
  const out = i / 21;
  const radius = INNER + (RIM - INNER) * out ** 1.25;
  const dash = Array.from({ length: 8 }, () => Math.round(6 + rand() * 70));
  const width = 1.4 + rand() * 4.5 * (1 - out * 0.5);
  const paint = heat(out);
  const opacity = 0.95 - out * 0.6;
  const start = t.accrete.start + (1 - out) * 1.3;
  /** Inner rings turn faster, as orbits do, in whole laps so the loop closes. */
  const lap = t.end / Math.max(1, Math.round(8 * (INNER / radius) ** 1.5));

  return [
    shape({
      geometry: circle(radius),
      stroke: { paint, width: width * 0.6 },
      opacity: opacity * 0.45,
      draw: track(0).to(1, span(start, 1)),
    }),
    shape({
      geometry: circle(radius),
      stroke: { paint, width, dash, cap: "round" },
      opacity: track(0).to(opacity, span(start + 0.3, 0.9)),
      rotate: track(0).to(360, span(0, lap), { curve: ease.linear }).loop(lap),
    }),
  ];
});

/** Half of the disk: the far half passes behind the shadow, the near one in front of it. */
export const disk = (half: "far" | "near") =>
  group(
    {
      ...TILT,
      mask: shape({
        geometry: rect(900, 450),
        at: [-450, half === "far" ? -450 : 0],
        fill: doppler,
      }),
    },
    group({ origin: "own", motion: swallow }, rings),
  );

/** The disk's glow, painted: a blur over the turning rings would run again every frame. */
const haze = shape({
  geometry: circle(RIM + 40),
  fill: radial({
    center: [0, 0],
    radius: RIM + 40,
    stops: [
      [0.2, "#FFF1D073"],
      [0.4, "#FFB25C40"],
      [0.7, "#C72E4F1A"],
      [1, "#4B163800"],
    ],
  }),
  mask: shape({ geometry: rect(900, 900), at: [-450, -450], fill: doppler }),
  opacity: track(0).to(1, t.accrete.at(0.4, 1.6)),
  motion: swallow,
});

/** Specks that spiral in from past the rim, each on its own lap. */
const debris = Array.from({ length: 34 }, (_, i) => {
  const at = polar(RIM + 20 + rand() * 90, rand() * 360);
  const lap = t.end / (2 + (i % 3));
  const phase = rand() * t.end;

  return shape({
    geometry: circle(1.4 + rand() * 1.8),
    at,
    fill: WHITE,
    origin: { frame: [0, 0] },
    rotate: track(0).to(320, span(0, lap), { curve: ease.linear }).loop(lap, { phase }),
    scale: track(1)
      .to(0.2, span(0, lap), { curve: (u) => u * u })
      .loop(lap, { phase }),
    opacity: track(0)
      .to(1, span(0, lap / 6), { curve: ease.linear })
      .to(0, span(lap * 0.8, lap * 0.2), { curve: ease.linear })
      .loop(lap, { phase }),
  });
});

export const aura = group(TILT, [
  haze,
  group(
    {
      origin: "own",
      opacity: track(1).to(0, drain, { curve: ease.in }).to(1, t.dawn.at(0, 1)),
      scale: track(1).to(0.25, drain, { curve: ease.in }).set(1, t.dawn),
      rotate: track(0).to(160, drain, { curve: ease.in }).set(0, t.dawn),
    },
    debris,
  ),
]);

/** A ring that bursts out at ignition, thickening as it grows. */
const burst = (radius: number, width: number, scale: number, over: number) =>
  shape({
    geometry: circle(radius),
    stroke: { paint: WHITE, width },
    scale: track(1).to(scale, t.ignite.at(0, over)),
    opacity: track(0)
      .to(1, t.ignite.at(0, 0.05))
      .to(0, t.ignite.at(0.05, over - 0.05)),
  });

export const shock = [group(TILT, burst(80, 2, 5.5, 1.4)), burst(62, 0.8, 9, 1.1)];
