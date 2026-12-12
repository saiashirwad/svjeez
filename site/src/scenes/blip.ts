import { required } from "../required.ts";
import { group, shape, circle, ease, ellipse, path, span, track } from "svjeez";
import type { Curve, Paint, SceneElement, Span, Track, Vec, Child, Layer, Layers } from "svjeez";

/** Blip's own colors, the same in light and dark. */
export const BLIP = {
  yellow: "#FFCA36",
  belly: "#F4AA23",
  stem: "#C47416",
  cheek: "#FF8054",
  ink: "#312338",
  foot: "#D27119",
} as const;

/** Where the feet meet the ground, in Blip's own units, so a squash or a pop pivots about them. */
export const GROUND: Vec = [104, 162];

/** The antenna bulb at rest, in Blip's own units. */
export const BULB: Vec = [104, 38];

/** The antenna stem runs up under the bulb, so the bulb can travel 6 units either way without showing the stem's end. */
const stem = path.parse("M104 60V36");

const body = path.parse(
  "M38 134C38 93 67 60 104 60S170 93 170 134Q170 162 139 162H69Q38 162 38 134Z",
);
const EYES = [81, 127] as const;

const rest: Vec = [0, 0];

/** A rise of `y` as an offset. */
const up = (y: number): Vec => [0, y];

interface PivotProps {
  /** The point turned and scaled about, in the frame the children are drawn in. */
  readonly around: Vec;
  /** Where that point lands; `around` by default. */
  readonly at?: Vec;
  readonly motion?: Layers;
}

/** Turns, scales and moves its children about `around`. */
export const pivot = (
  { around, at = around, motion }: PivotProps,
  children?: Child,
): SceneElement =>
  group({ at, origin: "at", motion }, group({ at: [-around[0], -around[1]] }, children));

/** An opacity that goes from `from` to `to` for each blink, a quarter of a second each. */
const blinking = (blinks: ReadonlyArray<number>, from: number, to: number): Track<number> =>
  blinks.reduce((t, at) => {
    const shut = span(at, 0.04);

    return t.to(to, shut).to(from, span(shut.end + 0.12, 0.08));
  }, track(from));

export interface BlipProps {
  readonly mood?: "happy" | "lost";
  /** Times each blink starts. A blink takes a quarter of a second. */
  readonly blinks?: ReadonlyArray<number>;
  /** Moves the whole blip about its middle: hops, bobs and rocks. */
  readonly body?: Layers;
  /** Squashes and stretches about the feet: width and height scales. */
  readonly stretch?: Track<Vec>;
  /** Moves the eyes and their glints inside the face: looking around. */
  readonly look?: Track<Vec>;
  /** Moves the bulb up and down its stem. Keep it within 6 units, or the stem shows its end. */
  readonly bulb?: Track<number>;
  /** Recolors the bulb. */
  readonly glow?: Track<Paint>;
  /** Draws feet under the body, each with its own motion. */
  readonly feet?: { readonly left?: Layers; readonly right?: Layers };
}

/** Blip, the svjeez mascot, in its own units: 208 wide, feet on the ground at `GROUND`. */
export const blip = ({
  mood = "happy",
  blinks = [],
  body: moves,
  stretch,
  look,
  bulb,
  glow,
  feet,
}: BlipProps): SceneElement => {
  const open = blinks.length > 0 ? blinking(blinks, 1, 0) : 1;
  const shut = blinking(blinks, 0, 1);

  return group(
    { motion: moves },
    pivot({ around: GROUND, motion: stretch && { scale: stretch } }, [
      feet &&
        group(
          [feet.left, feet.right].map((motion, i) =>
            shape({
              key: `foot${i}`,
              geometry: ellipse(14, 9),
              at: [required(EYES[i]), 160],
              fill: BLIP.foot,
              motion,
            }),
          ),
        ),
      shape({ geometry: stem, stroke: { paint: BLIP.stem, width: 6, cap: "round" } }),
      group({ at: BULB, motion: bulb && { offset: bulb.map(up) } }, [
        shape({ geometry: circle(11), fill: BLIP.belly }),
        shape({ geometry: circle(9.5), at: [0, -1.5], fill: glow ?? BLIP.yellow }),
      ]),
      shape({ geometry: body, fill: BLIP.yellow }),
      shape({
        geometry: path.parse(
          "M38 134Q38 162 69 162H139Q170 162 170 134C165 150 150 153 104 153S43 150 38 134Z",
        ),
        fill: BLIP.belly,
      }),
      [61, 147].map((x) =>
        shape({
          key: `cheek${x}`,
          geometry: ellipse(10, 6),
          at: [x, 128],
          fill: BLIP.cheek,
        }),
      ),
      group(
        { motion: look && { offset: look } },
        EYES.map((x) =>
          group({ key: `eye${x}` }, [
            group({ opacity: open }, [
              shape({ geometry: ellipse(7.5, 9.5), at: [x, 111], fill: BLIP.ink }),
              shape({ geometry: circle(2.5), at: [x - 2, 106], fill: "#FFFFFF" }),
            ]),
            blinks.length > 0 &&
              shape({
                geometry: path.parse("M-7 2Q0 -5 7 2"),
                at: [x, 112],
                stroke: { paint: BLIP.ink, width: 4.5, cap: "round" },
                opacity: shut,
              }),
          ]),
        ),
      ),
      mood === "lost"
        ? shape({
            geometry: path.parse("M96 130Q100 123 104 128T112 126"),
            stroke: { paint: BLIP.ink, width: 4.5, cap: "round" },
          })
        : shape({
            geometry: path.parse("M95 124Q104 135 113 124"),
            stroke: { paint: BLIP.ink, width: 4.5, cap: "round" },
          }),
    ]),
  );
};

export interface Hop {
  /** When the feet land. */
  readonly land: number;
  /** How high Blip rises, in its own units. */
  readonly height: number;
}

export interface Jumps {
  /** Blip's rise and fall. */
  readonly body: Track<Vec>;
  /** The squash before the leap, the stretch in the air, and the squash on landing. */
  readonly stretch: Track<Vec>;
  /** The bulb lags the body on its stem, then wobbles to rest after the landing. */
  readonly bulb: Track<number>;
}

/** The share of a full hop's air time that a hop of `height` takes. */
const lift = (height: number) => Math.sqrt(Math.min(1, Math.max(0.25, height / 64)));

/** When a hop is off the ground, from the launch to the landing: move Blip across over this span. */
export const flight = ({ land, height }: Hop): Span =>
  span(land - 0.4 * lift(height), 0.4 * lift(height));

/** The bulb lighting up for a moment at each of `times`, for Blip's `glow`. */
export const flashes = (times: ReadonlyArray<number>, lit: Paint = "#FFF3B0"): Track<Paint> =>
  times.reduce((t, at) => {
    const on = span(at, 0.05);

    return t.to(lit, on).to(BLIP.yellow, span(on.end, 0.45));
  }, track<Paint>(BLIP.yellow));

/**
 * Hops, each landing at its own time: a crouch, a launch, a little air and a squashy landing with a rebound. A hop
 * starts and ends at rest, and hops must be at least a second apart.
 */
export const jumps = (hops: ReadonlyArray<Hop>): Jumps => {
  let body = track(rest);
  let stretch = track<Vec>([1, 1]);
  let bulb = track(0);

  for (const { land, height } of hops) {
    const air = 0.2 * lift(height);
    const start = land - 0.3 - 0.4 * lift(height);

    const rise = span(start + 0.3, air);
    const crouch = span(start, 0.22);
    const push = span(crouch.end, 0.08);

    body = body
      .to(up(-height), rise, { curve: ease.out })
      .to(rest, span(rise.end, air), { curve: ease.in });

    const [, climb, top] = push.chain(air / 2, air / 2);
    const [brace, squash, rebound, settle] = span(land - 0.08, 0.08).chain(0.06, 0.12, 0.14);

    stretch = stretch
      .to([1.14, 0.8], crouch, { curve: ease.out })
      .to([0.86, 1.22], push, { curve: ease.out })
      .to([0.96, 1.06], climb)
      .to([1, 1], top)
      .to([0.92, 1.1], brace)
      .to([1.26, 0.74], squash, { curve: ease.out })
      .to([0.95, 1.07], rebound, { curve: ease.out })
      .to([1, 1], settle, { curve: ease.pop });

    const lag = span(start + 0.22, 0.08);
    const wobble = span(land - 0.06, 0.06).chain(0.05, 0.08, 0.08, 0.08, 0.08);

    bulb = wobble.reduce(
      (t, beat, i) =>
        t.to(required([-2, 6, -4, 2.5, -1, 0][i]), beat, { curve: i < 2 ? ease.out : ease.inOut }),
      bulb.to(5, lag).to(-5, span(lag.end, air), { curve: ease.inOut }),
    );
  }

  return { body, stretch, bulb };
};

export interface Walk {
  /** A bob and a rock on each step, for Blip's `body`. */
  readonly body: ReadonlyArray<Layer>;
  /** The feet taking turns, for Blip's `feet`. */
  readonly feet: { readonly left: Layer; readonly right: Layer };
}

/** A waddle over `when`, in `steps` steps. Move Blip along with it: a linear offset over the same span. */
export const waddle = (when: Span, steps: number): Walk => {
  const step = when.duration / steps;
  const half = step / 2;
  const each = Array.from({ length: steps }, (_, i) => i);
  const strides = each.map((i) => span(when.start + i * step, step));

  /** A rise and fall of `height` over each stride in `of`. */
  const bounce = (of: ReadonlyArray<number>, height: number, curve: Curve): Track<Vec> =>
    of.reduce((t, i) => {
      const rising = span(required(strides[i]).start, half);

      return t
        .to(up(height), rising, { curve })
        .to(rest, span(rising.end, half), { curve: ease.in });
    }, track(rest));

  const rock = strides
    .reduce((t, stride, i) => t.to(i % 2 ? 5 : -5, stride, { curve: ease.inOut }), track(0))
    .to(0, span(required(strides.at(-1)).end, 0.15));

  const foot = (side: number) => ({
    offset: bounce(
      each.filter((i) => i % 2 === side),
      -7,
      ease.out,
    ),
  });

  return {
    body: [{ offset: bounce(each, -5, ease.out) }, { rotate: rock }],
    feet: { left: foot(0), right: foot(1) },
  };
};
