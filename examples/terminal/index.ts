import {
  alpha,
  ease,
  enter,
  font,
  group,
  run,
  scene,
  shape,
  shown,
  span,
  stack,
  text,
  track,
  typed,
} from "svjeez";
import { chrome } from "../../site/src/scenes/kit";
import { mono, theme } from "../theme";

/** JetBrains Mono has no ✓, so this is Menlo's, or the viewer's own, given the width of one character. */
const tick = run({ font: font.system("Menlo"), advances: [12], fill: theme.green }, "✓");

/** Each command and the lines it prints. Add a row, and the typing, the layout and the loop's length follow. */
const session = [
  { command: "bun install", output: [run({ fill: theme.blue }, "installed 142 packages")] },
  { command: "bun test", output: [[tick, " 38 tests passed"]] },
  {
    command: "bun run build",
    output: [
      [tick, " dist/app.js   ", run({ fill: theme.magenta }, "29.4 KB")],
      [tick, " dist/app.css  ", run({ fill: theme.magenta }, " 6.0 KB")],
    ],
  },
];

const PROMPT = "❯ ";

/** Characters typed a second. */
const SPEED = 18;

/** Seconds before a command's output, between its lines, before the next prompt, and at the end. */
const THINK = 0.35;
const PRINT = 0.06;
const REST = 0.6;
const HOLD = 2;

let clock = 0.5;

const lines = session.map(({ command, output }, i) => {
  const typing = span(clock, (PROMPT + command).length / SPEED);
  const done = typing.end + THINK + output.length * PRINT;

  clock = done + REST;

  // The last command keeps its caret, which blinks once a second.
  const blinks = Array.from({ length: HOLD }, (_, second) => span(done + second, 0.5));
  const caret = i < session.length - 1 ? typing : [typing, ...blinks];

  return [
    text({ size: 20, fill: theme.text }, [
      typed([run({ fill: theme.blue }, PROMPT), command], typing),
      run({ fill: alpha(theme.text, 0.8), opacity: shown(caret, { fade: 0 }) }, "█"),
    ]),
    output.map((line, j) =>
      text(
        {
          size: 20,
          fill: theme.text,
          motion: enter(span(typing.end, THINK + j * PRINT), { curve: ease.hold }),
        },
        line,
      ),
    ),
  ];
});

const duration = clock - REST + HOLD;

export default scene(
  {
    fonts: { sans: mono },
    size: [960, 540],
    duration,
    title: "Terminal session",
    desc: "A terminal session installs dependencies, runs tests and builds, typed out line by line.",
    theme,
    still: duration - 0.75,
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: theme.background }),
    // chrome() draws its border half a unit in, which puts it 48 from every edge.
    group({ at: [47.5, 47.5] }, chrome([865, 445], "~/app")),
    // The lines sit 35 apart. They clear a frame early, so the loop ends on the empty screen it starts from.
    stack({ at: [80, 112.2], gap: 8.6, opacity: track(1).set(0, span(duration - 0.02)) }, lines),
  ],
);
