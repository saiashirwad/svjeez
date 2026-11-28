import { required } from "../../required.ts";
import {
  group,
  run,
  shape,
  text,
  circle,
  ease,
  enter,
  exit,
  line,
  path,
  rect,
  span,
  track,
  typed,
} from "svjeez";
import type { SceneElement, Span } from "svjeez";
import { mono, theme } from "./kit";

export interface Call {
  /** The tool and what it was given, as in Bash(svjeez check scene.ts). */
  readonly tool: string;
  readonly input: string;
  readonly result: string;
}

interface SessionProps {
  readonly at: readonly [number, number];
  readonly size: readonly [number, number];
  readonly title: string;
  readonly prompt: string;
  readonly calls: ReadonlyArray<Call>;
  /** What the agent says when it is done. */
  readonly reply: string;
  readonly typing: Span;
  /** When each call, then the reply, shows up. */
  readonly steps: ReadonlyArray<Span>;
  /** Where the sent message sits, below anything drawn above it; the calls follow. */
  readonly top?: number;
  /** The hint the empty prompt shows, after Try. */
  readonly placeholder: string;
}

const SIZE = 15;
const BAR = 40;

const appear = (when: Span) =>
  enter(when, { from: { opacity: 0, offset: [0, 4] }, curve: ease.out });

/** The ⎿ that hangs a result under its call. */
const hook = path().moveTo([0, -12]).lineTo([0, -5]).lineTo([8, -5]);

/** The spinner's ✻: six spokes, turning. */
export const spinner = (): SceneElement =>
  group(
    { motion: { rotate: track(0).to(180, span(0, 1.2), { curve: ease.linear }).loop(1.2) } },
    [0, 60, 120].map((turn) =>
      shape({
        geometry: line([-6, 0], [6, 0]),
        stroke: { paint: theme.clay, width: 2.2, cap: "round" },
        rotate: turn,
      }),
    ),
  );

export const session = (
  {
    at,
    size: [w, h],
    title,
    prompt,
    calls,
    reply,
    typing,
    steps,
    top = BAR + 36,
    placeholder,
  }: SessionProps,
  children?: SceneElement,
): SceneElement => {
  const sent = typing.start + typing.duration + 0.25;
  const input = h - 86;
  const row = (i: number) => top + 46 + i * 40;
  const done = required(steps.at(-1)).start;

  return group({ offset: [at[0], at[1]] }, [
    shape({
      geometry: rect(w, h, { radius: 10 }),
      fill: theme.surface,
      stroke: { paint: theme.line, width: 1 },
    }),
    shape({ geometry: line([0, BAR], [w, BAR]), stroke: { paint: theme.line, width: 1 } }),
    text({ font: mono, size: 14, at: [18, BAR / 2], anchor: "left", fill: theme.muted }, title),
    children,
    text(
      {
        font: mono,
        size: SIZE,
        at: [18, top],
        anchor: "baseline-left",
        fill: theme.muted,
        motion: appear(span(sent, 0.2)),
      },
      `> ${prompt}`,
    ),
    calls.map(({ tool, input, result }, i) =>
      group({ offset: [18, row(i)], motion: appear(required(steps[i])) }, [
        shape({ geometry: circle(4), at: [4, -5], anchor: "center", fill: theme.green }),
        text({ font: mono, size: SIZE, at: [18, 0], anchor: "baseline-left", fill: theme.text }, [
          run(tool),
          run({ fill: theme.muted }, `(${input})`),
        ]),
        group({ offset: [22, 20], motion: appear(span(required(steps[i]).start + 0.3, 0.2)) }, [
          shape({
            geometry: hook,
            stroke: { paint: theme.faint, width: 1.4, cap: "round", join: "round" },
          }),
          text(
            { font: mono, size: SIZE - 1, at: [16, 0], anchor: "baseline-left", fill: theme.muted },
            result,
          ),
        ]),
      ]),
    ),
    group({ offset: [18, row(calls.length)], motion: appear(required(steps.at(-1))) }, [
      shape({ geometry: circle(4), at: [4, -5], anchor: "center", fill: theme.text }),
      text(
        { font: mono, size: SIZE, at: [18, 0], anchor: "baseline-left", fill: theme.text },
        reply,
      ),
    ]),
    group(
      { offset: [24, input - 16], motion: [appear(span(sent + 0.1, 0.2)), exit(span(done, 0.2))] },
      [
        spinner(),
        text(
          { font: mono, size: SIZE - 1, at: [16, 5], anchor: "baseline-left", fill: theme.clay },
          "Noodling…",
        ),
      ],
    ),
    shape({ geometry: line([8, input], [w - 8, input]), stroke: { paint: theme.faint, width: 1 } }),
    shape({
      geometry: line([8, input + 40], [w - 8, input + 40]),
      stroke: { paint: theme.faint, width: 1 },
    }),
    text(
      { font: mono, size: SIZE, at: [18, input + 26], anchor: "baseline-left", fill: theme.text },
      ">",
    ),
    text(
      {
        font: mono,
        size: SIZE,
        at: [38, input + 26],
        anchor: "baseline-left",
        fill: theme.muted,
        opacity: track(1).to(0, span(typing.start - 0.06, 0.05)),
      },
      `Try "${placeholder}"`,
    ),
    text(
      { font: mono, size: SIZE, at: [38, input + 26], anchor: "baseline-left", fill: theme.text },
      typed(track("").to(prompt, typing).to("", span(sent, 0.05)), {
        by: "words",
        caret: { opacity: track(0).to(1, span(typing.start, 0.01)) },
      }),
    ),
    text(
      {
        font: mono,
        size: SIZE - 1,
        at: [38, input + 66],
        anchor: "baseline-left",
        fill: theme.muted,
      },
      "? for shortcuts",
    ),
    text(
      {
        font: mono,
        size: SIZE - 1,
        at: [w - 18, input + 66],
        anchor: "baseline-right",
        fill: theme.purple,
      },
      "Thinking on (tab to toggle)",
    ),
  ]);
};
