import {
  group,
  shape,
  stack,
  text,
  circle,
  ease,
  line,
  polygon,
  radial,
  rect,
  shadow,
  span,
  track,
} from "svjeez";
import type { Paint, SceneElement, Vec } from "svjeez";
import { OG_SIZE } from "@svjeez/og";
import { geist, mono } from "@examples/fonts/faces";
import { theme } from "@examples/theme";
import { BLIP, blip, GROUND, pivot } from "@examples/blip.ts";

export const fonts = { sans: geist, mono };

export const SIZE: Vec = [...OG_SIZE];
export const MARGIN = 80;

type Kids = SceneElement | ReadonlyArray<SceneElement>;

/** The card's plain background. */
export const backdrop = (): SceneElement =>
  shape({ geometry: rect(...SIZE), fill: theme.background });

interface TimelineProps {
  y?: number;
  marks?: number;
  /** The mark that is lit. */
  active?: number;
  accent?: Paint;
  /** A mark drawn as an empty outline: a frame that is not on the timeline. */
  missing?: number;
}

/** A track across the card with a diamond at each keyframe. */
export const timeline = ({
  y = 540,
  marks = 5,
  active = 0,
  accent = theme.yellow,
  missing,
}: TimelineProps): SceneElement => {
  const width = SIZE[0] - 2 * MARGIN;

  return group({ at: [MARGIN, y], anchor: "top-left" }, [
    shape({
      geometry: line([0, 0], [width, 0]),
      stroke: { paint: theme.raised, width: 4, cap: "round" },
    }),
    Array.from({ length: marks }, (_, i) =>
      shape({
        key: `k${i}`,
        geometry: rect(14, 14, { radius: 3 }),
        at: [(i / (marks - 1)) * width, 0],
        anchor: "center",
        rotate: 45,
        fill: i === missing ? theme.background : i === active ? accent : theme.border,
        stroke: i === missing ? { paint: theme.red, width: 2 } : undefined,
      }),
    ),
  ]);
};

interface CopyProps {
  title: string;
  text?: string;
  note?: string;
  titleSize?: number;
  textSize?: number;
  /** The column the text wraps to. */
  width?: number;
}

/** A title, a line under it and a small mono note, stacked and wrapped to a column. */
export const copy = ({
  title,
  text: body,
  note,
  titleSize = 96,
  textSize = 36,
  width = 600,
}: CopyProps): SceneElement =>
  stack({ gap: 28, align: "start" }, [
    text({ weight: 600, size: titleSize, width, fill: theme.text }, title),
    body !== undefined && body !== "" && text({ size: textSize, width, fill: theme.muted }, body),
    note !== undefined && note !== "" && text({ font: "mono", size: 22, fill: theme.border }, note),
  ]);

interface WindowProps {
  size: Vec;
  at?: Vec;
  /** The title bar's text. */
  title?: string;
  rotate?: number;
}

const BAR = 30;

/** A little window: traffic lights, a title and a body, whose children are placed from its top-left under the bar. */
export const cardWindow = (
  { size: [w, h], at = [0, 0], title, rotate }: WindowProps,
  children?: Kids,
): SceneElement =>
  group({ at, rotate, anchor: "center", origin: "center" }, [
    shape({
      geometry: rect(w, h, { radius: 12 }),
      fill: theme.surface,
      stroke: { paint: theme.raised, width: 1.5 },
      effects: [shadow({ color: "#000000", offset: [0, 10], blur: 24, opacity: 0.1 })],
    }),
    stack(
      { direction: "row", gap: 5, at: [12, BAR / 2], anchor: "left" },
      [theme.red, theme.yellow, theme.green].map((color, i) =>
        shape({ key: `l${i}`, geometry: circle(4), fill: color }),
      ),
    ),
    title !== undefined &&
      title !== "" &&
      text({ font: "mono", size: 12, at: [62, BAR / 2], anchor: "left", fill: theme.muted }, title),
    group({ at: [0, BAR], anchor: "top-left" }, [
      shape({ geometry: rect(w, h - BAR), fill: theme.surface, opacity: 0 }),
      children,
    ]),
  ]);

interface ChipProps {
  label: string;
  color: Paint;
  size: Vec;
  at?: Vec;
}

/** A pill with a colored dot and a mono label. */
export const chip = ({ label, color, size: [w, h], at }: ChipProps): SceneElement =>
  stack(
    {
      direction: "row",
      gap: 9,
      align: "center",
      ...(at && { at }),
      width: w,
      height: h,
      padding: [h / 2 - 5 - 1.5, 0],
      radius: h / 2,
      fill: theme.surface,
      stroke: { paint: theme.raised, width: 1.5 },
    },
    [
      shape({ geometry: circle(5), fill: color }),
      text({ font: "mono", size: 18, fill: theme.text }, label),
    ],
  );

/** A soft radial pool of color. */
export const glow = ({
  at,
  r = 190,
  color = "#FFC21A",
}: {
  at: Vec;
  r?: number;
  color?: `#${string}`;
}): SceneElement =>
  shape({
    geometry: circle(r),
    at,
    fill: radial({
      stops: [
        [0, `${color}59`],
        [1, `${color}00`],
      ],
    }),
  });

const bob = span(0, 2);

const bobbing = track(0)
  .to(-8, bob, { curve: ease.inOut })
  .to(0, span(bob.end, 2), { curve: ease.inOut })
  .loop(4);

/** How Blip holds itself on a card. Every part is optional; Blip's resting pose is the favicon. */
export interface Pose {
  /** Degrees Blip leans about its feet; 180 stands it on its head. */
  readonly tilt?: number;
  /** Width and height scales about its feet: [1.2, 0.8] squashes, [0.85, 1.2] stretches. */
  readonly stretch?: Vec;
  /** Where the eyes look, in Blip's own units, within about 6 either way. */
  readonly look?: Vec;
  /** The antenna bulb lit up. */
  readonly lit?: boolean;
  /** Feet under the body, each moved by its own offset (and turned, for a kick). */
  readonly feet?: { readonly left?: Vec; readonly right?: Vec; readonly kick?: number };
  /** Facing the other way. */
  readonly flip?: boolean;
}

/**
 * Blip, the svjeez mascot, posed. `at` is where its feet touch down and `size` its width; it bobs gently over a card
 * that is already complete at frame 0.
 */
export const mascot = ({
  at,
  size = 200,
  pose: { tilt = 0, stretch, look, lit, feet, flip } = {},
}: {
  at: Vec;
  size?: number;
  pose?: Pose;
}): SceneElement => {
  const scale = size / 208;

  return group(
    { motion: { offset: bobbing.map((y): Vec => [0, y]) } },
    pivot(
      { around: GROUND, at, motion: { rotate: tilt, scale: [flip ? -scale : scale, scale] } },
      blip({
        stretch: stretch && track<Vec>(stretch),
        look: look && track<Vec>(look),
        glow: lit ? track<Paint>("#FFF3B0") : undefined,
        feet: feet && {
          left: { offset: feet.left ?? [0, 0], rotate: -(feet.kick ?? 0) },
          right: { offset: feet.right ?? [0, 0], rotate: feet.kick ?? 0 },
        },
      }),
    ),
  );
};

/** A four-point sparkle. */
export const sparkle = ({
  at,
  size = 14,
  color = BLIP.yellow,
}: {
  at: Vec;
  size?: number;
  color?: Paint;
}) =>
  shape({
    geometry: polygon(
      [0, -1],
      [0.25, -0.25],
      [1, 0],
      [0.25, 0.25],
      [0, 1],
      [-0.25, 0.25],
      [-1, 0],
      [-0.25, -0.25],
    ),
    at,
    anchor: "center",
    scale: size,
    fill: color,
  });
