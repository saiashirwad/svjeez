import { ease, exit, group, rect, run, scene, shape, span, text, track, typed } from "svjeez";
import type { Vec } from "svjeez";
import { mono, theme } from "../../../examples/theme";
import { chrome } from "./kit";

const SIZE: Vec = [504, 340];
const D = 7;

const TYPE = 12.5;
const CELL = mono.measure(" ", TYPE);
const ROW = TYPE * 1.75;
const BASELINE = ROW * 0.7;

const PROMPT = "❯ ";
/** Characters typed a second. */
const SPEED = 90;
/** From a command to its output, and from there to the next prompt. */
const PAUSE = 0.35;
/** From one line of output to the next. */
const PRINT = 0.06;

const session = [
  {
    command: "npx svjeez frames hello.ts --times 0,1.5,3",
    output: [
      { fill: theme.border, line: "loop 4s, light" },
      { fill: theme.green, line: "frames/frame-00-0_000s.png" },
      { fill: theme.green, line: "frames/frame-01-1_500s.png" },
      { fill: theme.green, line: "frames/frame-02-3_000s.png" },
    ],
  },
  { command: "npx svjeez svg hello.ts --out hello.svg", output: [] },
  {
    command: "npx svjeez skill --install",
    output: [{ fill: theme.border, line: "installed the svjeez skills in .claude/skills" }],
  },
];

/** The last caret stays. Its command types inside one lit half-second, so it never blinks off mid-word. */
const blink = track(1).set(0, span(0.5)).loop(1);

let clock = 0.5;
let row = 0;

const entries = session.map(({ command, output }, i) => {
  const cells = PROMPT.length + command.length;
  const typing = span(clock, cells / SPEED);
  const printed = typing.end + PAUSE;
  const y = row * ROW;

  clock = printed + output.length * PRINT + PAUSE;
  row += 1 + output.length;

  return group({ opacity: track(0).set(1, span(typing.start)) }, [
    text(
      { font: "mono", size: TYPE, at: [0, y + BASELINE], fill: theme.text },
      typed([run({ fill: theme.blue }, PROMPT), command], typing),
    ),
    shape({
      geometry: rect(CELL, TYPE * 1.25),
      at: [0, y + ROW / 2],
      anchor: "left",
      fill: theme.text,
      fillOpacity: 0.8,
      opacity: i === session.length - 1 ? blink : track(1).set(0, span(typing.end)),
      motion: {
        offset: track<Vec>([0, 0]).to([cells * CELL, 0], typing, { curve: ease.steps(cells) }),
      },
    }),
    output.map(({ fill, line }, j) =>
      text(
        {
          font: "mono",
          size: TYPE,
          at: [0, y + (j + 1) * ROW + BASELINE],
          fill,
          opacity: track(0).set(1, span(printed + j * PRINT)),
        },
        line,
      ),
    ),
  ]);
});

export default scene(
  {
    fonts: { mono },
    size: SIZE,
    duration: D,
    title: "Terminal recordings",
    desc: "Three svjeez commands typed into a terminal: frames, svg and skill, each with its output.",
    theme,
    still: D - 1,
  },
  () => [
    chrome(SIZE, "~/hello, zsh", { mono: true }),
    group({ at: [24, 62], motion: exit(span(D - 0.5, 0.5)) }, entries),
  ],
);
