import { required } from "../required.ts";
import {
  group,
  shape,
  circle,
  ease,
  enter,
  exit,
  path,
  polygon,
  rect,
  span,
  tokens,
  track,
} from "svjeez";
import type { Geometry, Paint, Ref, SceneElement, Span, Vec, Anchor, Child, Layers } from "svjeez";

import { BLIP } from "./blip";

/** The picture's own colors by day and by night, which a palette leaves be. */
export const scenery = tokens({
  light: {
    sky: "#CFE6EE",
    mist: "#8FB8C7",
    hill: "#7FBF8F",
    far: "#A5D4AD",
    cloud: "#FFFFFF",
    string: "#3B3A45",
    sun: "#FFC21A",
    bite: "#00000000",
    ray: "#FFC21A",
    star: "#00000000",
  },
  dark: {
    sky: "#2C3440",
    mist: "#8FA3B8",
    hill: "#5F9E76",
    far: "#47785A",
    cloud: "#E9E2D4",
    string: "#E9E2D4",
    sun: "#F3ECD2",
    bite: "#2C3440",
    ray: "#00000000",
    star: "#F3ECD2",
  },
});

const skyShape = ([w, h]: Vec): Geometry => rect(w, h, { radius: [0, 0, 11, 11] });

/** The sky the picture is drawn on, `size` big, with its pieces clipped to it. */
export const skyView = ({ handle, size }: { handle: Ref; size: Vec }, children: Child) =>
  group({ ref: handle, clip: skyShape(size) }, [
    shape({ geometry: skyShape(size), fill: scenery.sky }),
    children,
  ]);

interface PieceProps {
  readonly at: Vec;
  readonly motion?: Layers;
}

/** A disc with ten rays that come in over `shine` and turn slowly; at night the rays go dark and a bite makes a moon. */
export const sun = ({ at, motion, shine, out }: PieceProps & { shine: Span; out: Span }) =>
  group({ offset: at }, [
    group(
      {
        origin: "at",
        motion: [enter(shine, { from: { scale: 0.6 }, curve: ease.pop }), exit(out)],
        rotate: track(0).to(30, span(shine.start, out.end - shine.start), { curve: ease.linear }),
      },
      Array.from({ length: 10 }, (_, i) =>
        group(
          { rotate: i * 36, origin: "at" },
          shape({ geometry: rect(14, 8, { radius: 4 }), at: [40, -4], fill: scenery.ray }),
        ),
      ),
    ),
    group({ origin: "at", motion }, [
      shape({ geometry: circle(30), fill: scenery.sun }),
      shape({ geometry: circle(25), offset: [13, -9], fill: scenery.bite }),
    ]),
  ]);

/** Stars that only night shows, twinkling in one after another from `when`. */
export const stars = ({
  points,
  when,
  out,
}: {
  points: ReadonlyArray<Vec>;
  when: Span;
  out: Span;
}) =>
  group(
    { motion: exit(out) },
    points.map((at, i) =>
      shape({
        geometry: circle(2.5),
        offset: at,
        fill: scenery.star,
        motion: enter(when.shift(i * 0.15), { from: { scale: 0 }, curve: ease.pop }),
      }),
    ),
  );

interface HillsProps {
  readonly size: Vec;
  /** When the near hill and then the far one rise from below the sky. */
  readonly rise: readonly [Span, Span];
  readonly out: Span;
}

/** Two rolling hills along the bottom of a sky `size` big. */
export const hills = ({ size: [w, h], rise: [near, far], out }: HillsProps) => {
  const rising = (when: Span, depth: number): Layers => [
    enter(when, { from: { offset: [0, depth], opacity: 1 }, curve: ease.pop }),
    exit(out, { to: { offset: [0, depth], opacity: 1 }, curve: ease.in }),
  ];

  return group({ offset: [0, h] }, [
    shape({
      geometry: path.parse(`M0 -40C120 -70 220 -130 330 -112C380 -104 400 -96 ${w} -92V0H0Z`),
      fill: scenery.far,
      motion: rising(far, 160),
    }),
    shape({
      geometry: path.parse(`M0 -58C70 -100 150 -104 230 -70C300 -42 360 -50 ${w} -66V0H0Z`),
      fill: scenery.hill,
      motion: rising(near, 140),
    }),
  ]);
};

/** The near hill's top, where Blip stands to fly the kite, in a sky `h` tall. */
export const summit = (h: number): Vec => [150, h - 95];

/** A diamond kite that turns about its tail, on a string from the tail down to `hand`, drawn in over `string`. */
export const kite = ({
  at: [x, y],
  motion,
  hand,
  string,
  out,
}: PieceProps & { hand: Vec; string: Span; out: Span }) =>
  group([
    shape({
      geometry: path()
        .moveTo([x, y])
        .curveTo([x + 10, y + 56], [x + 50, y + 76], hand),
      stroke: { paint: scenery.string, width: 2, cap: "round" },
      draw: track(0).to(1, string),
      motion: exit(out),
    }),
    group(
      { offset: [x, y], origin: "at", motion },
      shape({ geometry: polygon([0, -64], [22, -34], [0, 0], [-22, -34]), fill: BLIP.cheek }),
    ),
  ]);

/** A puffy cloud. */
export const cloud = ({ at, motion }: PieceProps) =>
  group(
    { offset: at, origin: "at", motion },
    shape({
      geometry: path.parse(
        "M-46 14C-62 14 -62 -8 -46 -10C-46 -28 -22 -34 -12 -20C-4 -38 26 -36 28 -14C46 -18 56 4 40 14Z",
      ),
      fill: scenery.cloud,
    }),
  );

interface BurstProps {
  /** Where and when each burst goes off: the dots fly out over its span. */
  readonly bursts: ReadonlyArray<{ readonly at: Vec | Anchor; readonly when: Span }>;
  /** The directions the dots fly, in degrees. */
  readonly angles: ReadonlyArray<number>;
  readonly reach: number;
  readonly fill?: Paint;
}

/** Dots flying out and fading, once for each burst: one set of dots, moved to each burst in turn. */
export const burst = ({ bursts, angles, reach, fill = BLIP.yellow }: BurstProps): SceneElement => {
  const where = bursts.reduce(
    (t, { at, when }) => t.set(at, span(when.start)),
    track<Vec>([0, 0]).set(required(bursts[0]).at, span(0)),
  );

  const fly = (deg: number) => {
    const to: Vec = [
      reach * Math.cos((deg * Math.PI) / 180),
      reach * Math.sin((deg * Math.PI) / 180),
    ];

    return bursts.reduce(
      ({ offset, opacity }, { when }) => ({
        offset: offset.set([0, 0], span(when.start)).to(to, when),
        opacity: opacity.set(1, span(when.start)).to(0, when),
      }),
      { offset: track<Vec>([0, 0]), opacity: track(0) },
    );
  };

  return group(
    angles.map((deg) => shape({ geometry: circle(3.5), offset: where, fill, motion: fly(deg) })),
  );
};
