import { google } from "@svjeez/fonts";
import { arc, ease, enter, exit, group, sequence, span, text } from "svjeez";
import type { Child, Geometry, Paint, SceneElement, Span, Vec } from "svjeez";

export const W = 1280;
export const H = 720;

/** Crossfade between shots, in seconds. */
export const FADE = 0.6;

export const serif = await google.family("Source Serif 4", [
  { weight: 400 },
  { weight: 400, italic: true },
  { weight: 600 },
]);

export const sans = await google.family("Instrument Sans", [{ weight: 400 }, { weight: 600 }]);
export const mono = await google("JetBrains Mono", { ligatures: false });
export const fonts = { serif, mono };

/** Anthropic-ish warm neutrals and the clay accent. */
export const ivory = "#F0EEE6";
export const slate = "#141413";
export const clay = "#D97757";
export const oat = "#E3DACC";

/**
 * A shot: a `sequence()` over its stage, whose contents fade in over the first `FADE` and out over the last, so
 * stages of a `timeline({ ... }, { gap: -FADE })` crossfade. `first`/`last` skip the fade at the film's ends.
 */
export const shot = (
  {
    when,
    first = false,
    last = false,
  }: {
    readonly when: Span;
    readonly first?: boolean;
    readonly last?: boolean;
  },
  children: Child,
): SceneElement =>
  sequence({ when }, [
    group(
      {
        motion: [
          !first && enter(span(0, FADE), { curve: ease.inOut }),
          !last && exit(span(when.duration - FADE, FADE), { curve: ease.inOut }),
        ],
      },
      children,
    ),
  ]);

/**
 * A caption in the launch-film voice: serif, sentence case, centered, rising in and fading out. `when` is the span it
 * is on screen, in the shot's own seconds.
 */
export const caption = (
  {
    when,
    fill,
    y = 112,
    size = 46,
    italic = false,
  }: {
    readonly when: readonly [start: number, duration: number];
    readonly fill: Paint;
    readonly y?: number;
    readonly size?: number;
    readonly italic?: boolean;
  },
  children: string,
): SceneElement =>
  text(
    {
      font: "serif",
      italic,
      size,
      letterSpacing: -size * 0.012,
      fill,
      at: [W / 2, y],
      anchor: "center",
      motion: [
        enter(span(when[0], 0.8), { from: { opacity: 0, offset: [0, 10] }, curve: ease.out }),
        exit(span(when[0] + when[1] - 0.6, 0.6), { curve: ease.inOut }),
      ],
    },
    children,
  );

/**
 * The horizon every shot rides on: a circle of `radius` whose top sits at `top`. `at(x)` gives the point on it above
 * screen x and the slope there in degrees, so a rider can sit on it and tilt with it.
 */
export interface Horizon {
  readonly center: Vec;
  readonly radius: number;
  readonly at: (x: number) => { readonly point: Vec; readonly angle: number };
  /** The visible stretch of the circle, centered on its top, in its own frame (center at the origin). */
  readonly visible: (sweep: number) => Geometry;
  /** The sweep, in degrees, that carries the circle past both screen edges: what a shared `horizon` arc draws. */
  readonly reach: number;
}

export const horizon = (top: number, radius: number): Horizon => {
  const center: Vec = [W / 2, top + radius];

  return {
    center,
    radius,
    at: (x) => {
      const dx = x - center[0];
      const dy = -Math.sqrt(radius * radius - dx * dx);

      return { point: [x, center[1] + dy], angle: (Math.atan2(dx, -dy) * 180) / Math.PI };
    },
    visible: (sweep) => arc({ radius, start: -90 - sweep / 2, sweep }),
    reach: (2 * Math.asin(Math.min(1, (W / 2 + 80) / radius)) * 180) / Math.PI,
  };
};

/**
 * The chapter label every shot carries in its top-left corner, like a slide in a presentation: a roman numeral and
 * the medium, in letter-spaced mono. It shows from 0.8 s to `length` − 0.8 s.
 */
export const chapter = ({
  numeral,
  medium,
  fill,
  length,
}: {
  readonly numeral: string;
  readonly medium: string;
  readonly fill: Paint;
  readonly length: number;
}): SceneElement =>
  text(
    {
      font: "mono",
      size: 12,
      letterSpacing: 2.4,
      fill,
      at: [48, 58],
      anchor: "top-left",
      motion: [
        enter(span(0.8, 0.6), { curve: ease.out }),
        exit(span(length - 1.4, 0.6), { curve: ease.inOut }),
      ],
    },
    `${numeral} · ${medium.toUpperCase()}`,
  );
