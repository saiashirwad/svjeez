import { code, codeLayout, ts } from "@svjeez/code";
import { Record } from "effect";
import {
  alpha,
  enter,
  exit,
  group,
  line,
  rect,
  scene,
  shape,
  shown,
  span,
  text,
  track,
} from "svjeez";
import type { Color, Span, Vec } from "svjeez";
import { mono, theme } from "../../../examples/theme";
import { CODE } from "../palettes";
import { chrome } from "./kit";

const SIZE: Vec = [504, 340];
const D = 10;

/** Two of a scene's children, with room for a note under each. */
const SOURCE = `shape({ geometry: wave,
  stroke: { paint: "#0A6CFF" },
  draw: track(0).to(1, span(1, 2)) }),



shape({ geometry: circle(8), fill: "#FF9F0A",
  motion: enter(span(3, 0.5)) }),`;

const style = { font: mono, size: 15, lineHeight: 1.6 } as const;
const layout = codeLayout(SOURCE, { ...style, at: [32, 60], anchor: [0, 0] });

/** When the spotlight is on the path's lines, and when on the dot's. */
const onPath = span(0.8, 3.2);
const onDot = span(4.4, 3.2);

/** A note hung from `word` by a short line, its box starting at the code's indent. */
const note = (word: string, color: Color, when: Span, says: string) => {
  const size = 14;
  const { center, y, height } = layout.find(word);
  const [left] = layout.point(2, 2);

  return group({ at: [left, y + height], opacity: shown(when, { fade: 0.2 }) }, [
    shape({
      geometry: line([0, 0], [0, 20]),
      at: [center[0] - left, 0],
      stroke: { paint: alpha(color, 0.6), width: 1.5, cap: "round" },
    }),
    shape({
      geometry: rect(mono.measure(says, size) + 20, size * 1.4 + 16, { radius: 6 }),
      at: [0, 20],
      fill: alpha(color, 0.08),
      stroke: { paint: alpha(color, 0.4) },
    }),
    text({ font: "mono", size, at: [10, 28 + size], fill: color }, says),
  ]);
};

export default scene(
  {
    fonts: { mono },
    size: SIZE,
    duration: D,
    title: "Code explainers",
    desc: "Five lines of TypeScript fade in. A spotlight moves across them and a note explains each shape: draw strokes the path on over two seconds, enter fades the dot in at three.",
    theme,
    still: onPath.start + 1.5,
  },
  () => [
    chrome(SIZE, "wave.ts", { mono: true }),
    group({ motion: exit(span(D - 0.5, 0.5)) }, [
      code({
        ...style,
        lang: ts,
        palette: Record.map(CODE, (token) => theme[token]),
        at: layout.origin,
        part: (own) => {
          const away = own.line < 4 ? onDot : onPath;

          return { opacity: track(1).to(0.28, away.at(0, 0.3)).to(1, away.at(-0.3)) };
        },
        motion: enter(span(0.1, 0.5), { from: { offset: [0, 6] } }),
        source: SOURCE,
      }),
      note("draw", theme.blue, onPath, "draw strokes the path on."),
      note("enter", theme.orange, onDot, "enter() fades the dot in."),
    ]),
  ],
);
