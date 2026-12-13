import { circle, ease, ellipse, enter, exit, group, path, shape, span, text, track } from "svjeez";
import type { Layer } from "svjeez";
import { r1 } from "./look";
import type { Cx } from "./look";
import { INK } from "./palette";

export type Blink = readonly [number, number];

export const blinkAt = (cx: Cx): Blink => {
  const a = 0.5 + cx.rand() * 3;

  return [a, a + 3.6 + cx.rand() * 0.6];
};

const blinkOpen = ([a, b]: Blink) =>
  track(1)
    .set(0, span(a))
    .set(1, span(a + 0.16))
    .set(0, span(b))
    .set(1, span(b + 0.16));

const blinkShut = ([a, b]: Blink) =>
  track(0)
    .set(1, span(a))
    .set(0, span(a + 0.16))
    .set(1, span(b))
    .set(0, span(b + 0.16));

export const Eye = ({
  cx,
  x,
  y,
  r,
  look,
  blink,
}: {
  cx: Cx;
  x: number;
  y: number;
  r: number;
  look?: Layer;
  blink: Blink;
}) =>
  group({ at: [r1(x), r1(y)] }, [
    group({ motion: { opacity: blinkOpen(blink) } }, [
      shape({
        geometry: circle(r1(r)),
        fill: cx.pal.eye,
        stroke: { paint: cx.ink, width: 1.6 },
      }),
      group({ motion: look }, [
        shape({ geometry: ellipse(r1(r * 0.36), r1(r * 0.78)), fill: INK }),
        shape({
          geometry: circle(r1(Math.max(1, r * 0.18))),
          at: [r1(-r * 0.12), r1(-r * 0.3)],
          fill: "#fff",
        }),
      ]),
    ]),
    shape({
      geometry: path.parse(`M${r1(-r)} 0Q0 ${r1(r * 0.7)} ${r1(r)} 0`),
      stroke: { paint: cx.ink, width: 1.8, cap: "round" },
      opacity: blinkShut(blink),
    }),
  ]);

export const Speech = ({
  cx,
  text: words,
  size,
  delay,
}: {
  cx: Cx;
  text: string;
  size: number;
  delay: number;
}) =>
  group(
    {
      motion: [
        enter(span(delay, 0.3), { from: { scale: 0, rotate: -25 }, curve: ease.pop }),
        exit(span(delay + 1.15, 0.35), { to: { opacity: 0, offset: [0, -10] } }),
      ],
    },
    [
      shape({
        geometry: path.parse(`M-4 6l-7 7M2 8l1 9M-9 -1l-9 -2`),
        stroke: { paint: cx.ink, width: 1.8, cap: "round" },
      }),
      text(
        {
          at: [6, 0],
          size: r1(size),
          italic: true,
          weight: 700,
          fill: INK,
        },
        words,
      ),
    ],
  );
