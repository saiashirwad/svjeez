import {
  align,
  count,
  ease,
  enter,
  exit,
  group,
  numeral,
  scene,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import type { Span, TextContent } from "svjeez";

import { geist } from "../fonts/faces";
import { theme } from "../theme";

interface StatProps {
  readonly label: string;
  readonly at: Span;
}

const leave = span(5.4, 0.4);

const stat = ({ label, at }: StatProps, value: TextContent) =>
  stack(
    {
      gap: 6,
      padding: 16,
      width: 196,
      radius: 12,
      fill: theme.surface,
      motion: [enter(at, { from: { offset: [0, 8] } }), exit(leave)],
    },
    [
      text({ size: 12, fill: theme.muted }, label),
      text({ weight: 600, size: 26, fill: theme.text }, value),
    ],
  );

const climb = (from: number, to: number, start: number) =>
  track(from).to(to, span(start, 2.2), { curve: ease.out });

export default scene(
  {
    fonts: { sans: geist },
    size: [660, 150],
    duration: 6,
    title: "Numbers that count",
    desc: "Three cards fade in and their numbers count up to revenue, signups and uptime, then the cards fade out.",
    theme,
    still: 4,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      align(
        stack({ direction: "row", gap: 16 }, [
          stat({ label: "Revenue", at: span(0.2, 0.4) }, ["$", count(climb(0, 1_284_500, 0.5))]),
          stat({ label: "Signups", at: span(0.35, 0.4) }, count(climb(0, 48_213, 0.65))),
          stat({ label: "Uptime", at: span(0.5, 0.4) }, [
            count(climb(90, 99.98, 0.8), { format: numeral({ decimals: 2 }) }),
            "%",
          ]),
        ]),
      ),
    ]),
);
