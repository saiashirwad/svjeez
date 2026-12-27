import {
  alpha,
  circle,
  ease,
  group,
  line,
  linear,
  path,
  polar,
  radial,
  random,
  rect,
  shape,
  span,
  track,
  wiggle,
} from "svjeez";
import type { Hex, Keyframe, Paint, Vec } from "svjeez";
import { required } from "../required.ts";
import { H, W, t } from "./kit";

const STAR = "#E8EEFF";

export const backdrop = shape({
  geometry: rect(W, H),
  fill: linear({ angle: 90, stops: ["#05050F", "#020208"] }),
});

/** A cloud of gas over the whole sky, 40 past its edges, that drifts through three colors and back. */
const cloud = (center: Vec, opacity: number, hues: readonly [Hex, Hex, Hex]) => {
  const gas = (hue: Hex) =>
    radial({ center, radius: [624, 372], stops: [alpha(hue, opacity), "#02020800"] });

  const [first, second, third] = span(0, t.end / 3).chain(t.end / 3, t.end / 3);

  return shape({
    geometry: rect(W + 80, H + 80),
    at: [-40, -40],
    fill: track<Paint>(gas(hues[0]))
      .to(gas(hues[1]), first, { curve: ease.inOut })
      .to(gas(hues[2]), second, { curve: ease.inOut })
      .to(gas(hues[0]), third, { curve: ease.inOut }),
  });
};

export const nebula = [
  cloud([187.2, 186], 0.55, ["#2B1E6B", "#123A6B", "#3A1450"]),
  cloud([894.4, 483.6], 0.35, ["#4A1630", "#2B1E6B", "#5A2A12"]),
];

const rand = random(2026);
const TINTS: ReadonlyArray<Hex> = [STAR, "#CFE0FF", "#FFE6C7", STAR];

const STARS = Array.from({ length: 220 }, (_, i) => ({
  at: [-30 + rand() * (W + 60), -30 + rand() * (H + 60)] as const,
  radius: 0.3 + rand() ** 3 * 1.4,
  tint: required(TINTS[i % TINTS.length]),
}));

const sparkle = path()
  .moveTo([0, -7])
  .quadTo([0, 0], [7, 0])
  .quadTo([0, 0], [0, 7])
  .quadTo([0, 0], [-7, 0])
  .quadTo([0, 0], [0, -7])
  .close();

export const stars = [
  STARS.map(({ at, radius, tint }, i) =>
    shape({
      geometry: circle(radius),
      at,
      fill: tint,
      motion: [
        i % 6 === 0 &&
          wiggle({ opacity: 0.7 }, { seed: `star-${i}`, rate: 3, curve: ease.hold, period: 6 }),
      ],
    }),
  ),
  STARS.filter(({ radius }) => radius > 1.35).map(({ at }, i) => {
    const next = random(`flare-${i}`);

    /** Loops through six random values around 1. A wiggle() would stretch the star: it moves x and y apart. */
    const pulse = (by: number, most = Infinity) => {
      const values = Array.from({ length: 6 }, () => Math.min(most, 1 + by * (next() * 2 - 1)));

      return track(
        [...values, required(values[0])].map((value, k): Keyframe<number> => [
          k,
          value,
          ease.inOut,
        ]),
      ).loop(6);
    };

    return group({ at, opacity: pulse(0.5, 1), scale: pulse(0.3) }, [
      shape({
        geometry: circle(9),
        fill: radial({ center: [0, 0], radius: 9, stops: [alpha(STAR, 0.5), alpha(STAR, 0)] }),
      }),
      shape({ geometry: sparkle, fill: STAR }),
    ]);
  }),
];

/** Star trails that streak past on the way in, in waves. */
export const warp = Array.from({ length: 6 }, (_, wave) => {
  const pass = t.fall.at(wave * 0.16, 0.6 + rand() * 0.3);

  return group(
    {
      origin: "own",
      scale: track(1).to(8, pass, { curve: ease.in }),
      opacity: track(0).to(0.9, pass.at(0, 0.12)).to(0, pass.at(0.12), { curve: ease.in }),
    },
    Array.from({ length: 15 }, () => {
      const angle = rand() * 360;
      const from = 20 + rand() * 60;
      const to = from + 8 + rand() * 22;

      return shape({
        geometry: line(polar(from, angle), polar(to, angle)),
        stroke: { paint: "#DCE6FF", width: 0.6 + rand() * 1.6, cap: "round", fixedWidth: true },
      });
    }),
  );
});
