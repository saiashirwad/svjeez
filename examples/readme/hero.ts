import {
  align,
  arrow,
  circle,
  count,
  ease,
  group,
  line,
  morph,
  numeral,
  pattern,
  rect,
  ref,
  scene,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import type { Child, Paint, Ref, Vec } from "svjeez";
import { mono, theme } from "../theme";

const spring = ease.spring({ stiffness: 185, damping: 15 });
const forward = span(0.4, spring.settle);
const back = span(3.4, spring.settle);

const signal = track(0).to(1, forward, { curve: spring }).to(0, back, { curve: spring });

const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));

const coil = (v: number) => {
  const top = 52 - 28 * v;
  const bottom = 70;
  const turns = 5;
  const step = (bottom - top) / turns;
  const mid = 69;

  return line(
    [mid, bottom],
    ...Array.from({ length: turns - 1 }, (_, k): Vec => {
      const i = k + 1;

      return [mid + (i % 2 === 1 ? -13 : 13), bottom - i * step];
    }),
    [mid, top],
  );
};

const TILES = [
  { key: "a", color: theme.blue, height: 20 },
  { key: "b", color: theme.cyan, height: 36 },
  { key: "c", color: theme.magenta, height: 50 },
  { key: "d", color: theme.green, height: 30 },
] as const;

const gridState = group(
  TILES.map(({ key, color }, i) =>
    shape({
      key,
      geometry: rect(20, 20, { radius: 5 }),
      at: [50 + (i % 2) * 26, 15 + Math.floor(i / 2) * 26],
      fill: color,
    }),
  ),
);

const barsState = group(
  TILES.map(({ key, color, height }, i) =>
    shape({
      key,
      geometry: rect(20, height, { radius: 5 }),
      at: [22 + i * 27, 63 - height],
      fill: color,
    }),
  ),
);

const [driver, stage, output] = [ref(), ref(), ref()];

interface CardProps {
  readonly handle: Ref;
  readonly dot: Paint;
  readonly title: string;
  readonly tag: string;
  readonly footer: Child;
  readonly width: number;
  readonly lift?: boolean;
}

const card = (
  { handle, dot, title, tag, footer, width, lift }: CardProps,
  children: Child,
): Child =>
  stack(
    {
      ref: handle,
      width,
      height: 160,
      padding: [14, 12],
      justify: "spread",
      radius: 12,
      fill: theme.surface,
      stroke: { paint: theme.border, width: 1 },
      motion: lift ? { offset: signal.map((v): Vec => [0, -24 * v]) } : undefined,
    },
    [
      stack({ direction: "row", width: width - 30, justify: "spread", align: "center" }, [
        stack({ direction: "row", gap: 7, align: "center" }, [
          shape({ geometry: circle(4), fill: dot }),
          text({ font: mono, size: 12, fill: theme.text }, title),
        ]),
        text({ font: mono, size: 11, fill: theme.muted }, tag),
      ]),
      children,
      footer,
    ],
  );

const dots = pattern({
  size: [20, 20],
  tile: shape({ geometry: circle(1), offset: [10, 10], fill: theme.border, opacity: 0.35 }),
});

export default scene(
  {
    size: [720, 276],
    duration: 6,
    title: "Composable zero-JS SVG",
    desc: "One spring track stretches a coil with a live readout, lifts a card whose tiles morph from a grid into bars while ref-attached arrows follow its edges, and drives a ring gauge with a zero-JS counter.",
    theme,
    still: 2.5,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      shape({ geometry: canvas.rect, fill: dots }),
      align({ place: "center", motion: { offset: [0, 6] } }, [
        stack({ direction: "row", gap: 56, align: "center" }, [
          card(
            {
              handle: driver,
              dot: theme.blue,
              title: "track",
              tag: "spring",
              width: 168,
              footer: text({ font: mono, size: 11, fill: theme.muted }, [
                "value ",
                count(signal, { format: numeral({ decimals: 2 }), rate: 14 }),
              ]),
            },
            group([
              shape({ geometry: rect(138, 76, { radius: 8 }), fill: theme.background }),
              shape({
                geometry: line([14, 24], [124, 24]),
                stroke: { paint: theme.border, width: 1, dash: [3, 4] },
              }),
              shape({
                geometry: line([34, 70], [104, 70]),
                stroke: { paint: theme.border, width: 2, cap: "round" },
              }),
              shape({
                geometry: signal.map(coil),
                stroke: { paint: theme.blue, width: 2.2, cap: "round", join: "round" },
              }),
              shape({
                geometry: circle(8.5),
                offset: signal.map((v): Vec => [69, 52 - 28 * v]),
                fill: theme.blue,
              }),
            ]),
          ),

          card(
            {
              handle: stage,
              dot: theme.magenta,
              title: "morph",
              tag: "ref()",
              width: 176,
              lift: true,
              footer: text({ font: mono, size: 11, fill: theme.muted }, "grid → bars · ref()"),
            },
            group([
              shape({ geometry: rect(146, 76, { radius: 8 }), fill: theme.background }),
              morph.between([gridState, barsState, gridState], [span(0.4, 0.7), span(3.4, 0.7)], {
                curve: ease.pop,
                stagger: 0.05,
              }),
            ]),
          ),

          card(
            {
              handle: output,
              dot: theme.green,
              title: "count",
              tag: "0 KB JS",
              width: 168,
              footer: text({ font: mono, size: 11, fill: theme.muted }, "pure css + smil"),
            },
            group([
              shape({ geometry: rect(138, 76, { radius: 8 }), fill: theme.background }),
              shape({
                geometry: circle(28),
                offset: [69, 38],
                stroke: { paint: theme.raised, width: 5.5 },
              }),
              shape({
                geometry: circle(28),
                offset: [69, 38],
                origin: "center",
                rotate: -90,
                stroke: { paint: theme.green, width: 5.5, cap: "round" },
                draw: signal.map((v) => clamp(v, 0.02, 1)),
              }),
              text({ font: mono, size: 14, at: [69, 38], anchor: "center", fill: theme.text }, [
                count(
                  signal.map((v) => clamp(v) * 100),
                  { rate: 16 },
                ),
                "%",
              ]),
            ]),
          ),
        ]),
      ]),

      arrow({
        from: driver.right,
        to: stage.left,
        inset: 8,
        stroke: { paint: theme.blue, width: 2 },
      }),
      arrow({
        from: stage.right,
        to: output.left,
        inset: 8,
        stroke: { paint: theme.magenta, width: 2 },
      }),

      align({ place: "bottom", inset: 16 }, [
        text(
          { font: mono, size: 11, fill: theme.muted },
          "one spring track · keyed morph() · moving ref() anchors · zero-JS count()",
        ),
      ]),
    ]),
);
