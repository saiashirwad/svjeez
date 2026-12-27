import {
  blur,
  circle,
  ease,
  enter,
  exit,
  group,
  line,
  linear,
  path,
  shadow,
  shape,
  span,
  track,
  wiggle,
} from "svjeez";
import type { Child, Hex } from "svjeez";
import { WHITE, t } from "./kit";

/**
 * Light that glows: a drawing over a blurred copy of itself. The sharp shadow under the blur doubles its density, as a
 * second blurred copy would, but in one pass of the filter.
 */
const glowing = (radius: number, color: Hex, light: Child) => [
  group({ effects: [blur(radius), shadow({ color })] }, light),
  light,
];

/** The far side of the disk, its light bent over the shadow and, fainter, under it. */
const arches = [
  { rx: 98, ry: 90, over: true, width: 16, opacity: 0.35, when: t.lens.at(0.2, 1.2) },
  { rx: 76, ry: 72, over: true, width: 5, opacity: 1, when: t.lens.at(0, 0.9) },
  { rx: 70, ry: 64, over: false, width: 2.5, opacity: 0.5, when: t.lens.at(0.4, 0.9) },
].map(({ rx, ry, over, width, opacity, when }) => {
  const y = over ? 4 : -4;

  return shape({
    geometry: path().moveTo([-rx, y]).arcTo(rx, ry, 0, false, over, [rx, y]),
    stroke: {
      paint: linear({
        angle: 90,
        stops: [
          [0, "#FFF4D6"],
          [0.6, "#FFB25CB3"],
          [1, "#FF6A3D00"],
        ],
      }),
      width,
      cap: "round",
    },
    opacity,
    draw: track(0).to(1, when),
  });
});

/** Light caught in orbit, in two rings that close around the shadow from opposite ends. */
const photons = [
  { radius: 60, width: 2.2, opacity: 1, rotate: -90, when: t.lens.at(0, 0.8) },
  { radius: 63, width: 0.8, opacity: 0.5, rotate: 90, when: t.lens.at(0.2, 0.8) },
].map(({ radius, width, opacity, rotate, when }) =>
  shape({
    geometry: circle(radius),
    stroke: { paint: WHITE, width },
    opacity,
    rotate,
    draw: track(0).to(1, when, { curve: ease.inOut }),
  }),
);

/** The fall is this group growing until its black covers the canvas. */
export const hole = group(
  {
    origin: "own",
    scale: track(0.01)
      .to(1, t.open.at(0, 0.9), { curve: ease.pop })
      .to(13, t.fall, { curve: ease.in }),
    opacity: track(0).set(1, t.open).to(0, t.dawn.at(0, 1), { curve: ease.inOut }),
  },
  [
    glowing(4, "#FFCF8C", arches),
    shape({ geometry: circle(57), fill: "#000000" }),
    glowing(4, WHITE, photons),
  ],
);

const beams = [-1, 1].map((side) => {
  const [from, to] = [[0, side * 58] as const, [0, side * 560] as const];
  const geometry = line(from, to);

  const paint = linear({
    from,
    to,
    stops: [
      [0, "#FFFFFF"],
      [0.3, "#9DB8FFE6"],
      [1, "#6A5CFF00"],
    ],
  });

  return [
    shape({ geometry, stroke: { paint, width: 14, cap: "round" }, opacity: 0.18 }),
    shape({
      geometry,
      stroke: { paint, width: 2.4, cap: "round" },
      draw: track(0).to(1, t.ignite.at(0, 0.35)),
    }),
    shape({
      geometry,
      stroke: {
        paint: WHITE,
        width: 1.6,
        cap: "round",
        dash: [16, 54],
        dashOffset: track(0).to(-70, span(0, 0.1), { curve: ease.linear }).loop(0.1),
      },
    }),
  ];
});

export const jets = group(
  {
    motion: [
      enter(t.ignite.at(0, 0.1)),
      exit(t.collapse.at(0, 0.1), { curve: ease.in }),
      wiggle({ opacity: 0.3 }, { seed: "jet", rate: 18, curve: ease.hold, period: 1.5 }),
    ],
  },
  glowing(5, "#C8D6FF", group({ rotate: -12, origin: "own" }, beams)),
);
