import { code, codeLayout, ts } from "@svjeez/code";
import { Record } from "effect";
import {
  alpha,
  circle,
  ease,
  enter,
  exit,
  font,
  group,
  line,
  moved,
  rect,
  run,
  scene,
  sequence,
  shape,
  span,
  text,
  timeline,
  track,
} from "svjeez";
import type { Color, Curve, Span, Vec } from "svjeez";
import { blip } from "../../../examples/blip";
import { mono, theme } from "../../../examples/theme";
import { CODE } from "../palettes";
import { chrome } from "./kit";

const D = 7;

/** What Blip does, in the seconds the lanes count. */
const t = timeline({ pop: 0.6, wait: 1.5, tilt: 0.5, back: 0.4 });

interface Step {
  readonly to: number;
  readonly over: Span;
  readonly curve?: Curve;
}

/** One channel of motion: its code and its lane are built from the same steps as Blip's track. */
const channel = (color: Color, from: number, steps: ReadonlyArray<Step>) => ({
  color,
  steps,
  track: steps.reduce((moving, { to, over, curve }) => moving.to(to, over, { curve }), track(from)),
  source: steps.reduce(
    (written, { to, over, curve }) =>
      `${written}.to(${to}, ${over === t.pop ? "pop" : over === t.tilt ? "tilt" : "back"}${curve ? ", { curve: ease.pop }" : ""})`,
    `track(${from})`,
  ),
});

const channels = {
  opacity: channel(theme.blue, 0, [{ to: 1, over: t.pop.at(0, t.pop.duration), curve: ease.pop }]),
  y: channel(theme.blue, 40, [{ to: 0, over: t.pop.at(0, t.pop.duration), curve: ease.pop }]),
  scale: channel(theme.magenta, 1, [
    { to: 1.4, over: t.tilt.at(0, t.tilt.duration) },
    { to: 1, over: t.back.at(0, t.back.duration) },
  ]),
  rotate: channel(theme.orange, 0, [
    { to: -12, over: t.tilt.at(0, t.tilt.duration) },
    { to: 0, over: t.back.at(0, t.back.duration) },
  ]),
};

const SOURCE = `const pop = span(${t.pop.start}, ${t.pop.duration});
const tilt = pop.next(${t.tilt.duration}, ${t.wait.duration});
const back = tilt.next(${t.back.duration});
const opacity = ${channels.opacity.source};
const y = ${channels.y.source};
const scale = ${channels.scale.source};
const rotate = ${channels.rotate.source};`;

const rounded = font.system("ui-rounded", {
  fallback: ["'SF Pro Rounded'", "-apple-system", "system-ui", "sans-serif"],
});

interface Layout {
  readonly size: Vec;
  readonly divider: readonly [Vec, Vec];
  readonly type: { readonly at: Vec; readonly size: number; readonly lineHeight: number };
  readonly stage: { readonly at: Vec; readonly size: Vec };
  readonly names: number;
  readonly start: Vec;
  readonly second: number;
  readonly pitch: number;
  readonly highlight: ReadonlyArray<
    readonly [first: number, last: number, at: number, over: number]
  >;
}

export const motions = ({
  size,
  divider,
  type,
  stage,
  names,
  start,
  second,
  pitch,
  highlight,
}: Layout) => {
  const style = { font: mono, size: type.size, lineHeight: type.lineHeight };
  const layout = codeLayout(SOURCE, { ...style, at: type.at, anchor: [0, 0] });

  /** A box around these code lines. */
  const lines = (first: number, last = first) => {
    const boxes = layout.lines
      .slice(first - 1, last)
      .map((words, i) => layout.box(first + i, words.search(/\S/)));
    const left = Math.min(...boxes.map(({ x }) => x));
    const right = Math.max(...boxes.map(({ x, width }) => x + width));
    const [, top] = layout.point(first);

    return moved(
      rect(right - left + 12, (last - first + 1) * type.size * type.lineHeight + 12, {
        radius: 8,
      }),
      [left - 6, top - 6],
    );
  };

  const bottom = 28 + 3 * pitch;

  return scene(
    {
      size,
      duration: D,
      title: "Motions on a timeline",
      desc: "Seven lines of current TypeScript define four tracks, and light up as they play. Each track is drawn as its own lane and a playhead sweeps across them as Blip fades in, jumps into place, grows and turns its head with the scale and rotate tracks.",
      theme,
      still: D - 1,
    },
    () => [
      chrome(size, "motion.ts"),
      shape({ geometry: line(...divider), stroke: { paint: theme.raised, width: 1 } }),
      group({ motion: exit(span(D - 0.5, 0.5)) }, [
        code({
          ...style,
          lang: ts,
          palette: Record.map(CODE, (token) => theme[token]),
          at: layout.origin,
          motion: enter(span(0.1, 0.5), { from: { offset: [0, 6] } }),
          source: SOURCE,
        }),
        shape({
          geometry: rect(...stage.size, { radius: 10 }),
          at: stage.at,
          fill: theme.surface,
        }),
        sequence({ when: span(0.9) }, [
          highlight.map(([first, last, at, over], i) =>
            shape({
              key: `highlight${i}`,
              geometry: lines(first, last),
              fill: alpha(theme.blue, 0.14),
              motion: enter(span(at, over)),
            }),
          ),
          group(
            {
              at: [stage.at[0] + stage.size[0] / 2, stage.at[1] + stage.size[1] / 2 + 3.5],
              anchor: "center",
              scale: 0.48,
              motion: {
                opacity: channels.opacity.track,
                offset: channels.y.track.map((y): Vec => [0, y]),
                scale: channels.scale.track,
                rotate: channels.rotate.track,
              },
            },
            blip({ blinks: [1.6, 3.7], feet: {} }),
          ),
          group({ at: start }, [
            [0, 1, 2, 3, 4].map((s) =>
              group({ key: s, at: [s * second, 0] }, [
                text(
                  { size: 11, at: [0, -6], anchor: "baseline", fill: theme.border },
                  run({ font: rounded, advances: [s === 1 ? 5.2 : 7, 5.8] }, `${s}s`),
                ),
                shape({
                  geometry: line([0, 0], [0, bottom]),
                  stroke: { paint: theme.border, width: 1, dash: [2, 4] },
                }),
              ]),
            ),
            Object.entries(channels).map(([name, { color, steps }], i) =>
              group({ key: name, at: [0, 6 + i * pitch] }, [
                text({ size: 12, at: [names - start[0], 12], fill: theme.muted }, name),
                steps.map(({ over }, step) => {
                  const width = over.duration * second;
                  const bar = rect(width, 16, { radius: 8 });

                  return group({ key: `step${step}`, at: [over.start * second, 0], clip: bar }, [
                    shape({ geometry: bar, fill: theme.raised }),
                    shape({
                      geometry: bar,
                      at: track<Vec>([-width, 0]).to([0, 0], over, { curve: ease.linear }),
                      fill: color,
                    }),
                  ]);
                }),
              ]),
            ),
            group(
              {
                at: track<Vec>([0, 0]).to([t.end * second, 0], span(0, t.end), {
                  curve: ease.linear,
                }),
              },
              [
                shape({
                  geometry: line([0, 0], [0, bottom]),
                  stroke: { paint: theme.text, width: 1.5 },
                }),
                shape({ geometry: circle(4), fill: theme.text }),
              ],
            ),
          ]),
        ]),
      ]),
    ],
  );
};

export default motions({
  size: [1032, 420],
  divider: [
    [452, 40],
    [452, 420],
  ],
  type: { at: [28, 60], size: 14, lineHeight: 1.9 },
  stage: { at: [476, 62], size: [532, 132] },
  names: 480,
  start: [548, 232],
  second: 112,
  pitch: 40,
  highlight: [
    [1, 3, 0.4, 0.6],
    [1, 3, 1.4, 0.4],
    [4, 4, 2.2, 0.4],
    [5, 7, 2.7, 0.4],
  ],
});
