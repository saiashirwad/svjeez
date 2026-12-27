import {
  circle,
  ease,
  enter,
  exit,
  font,
  group,
  linear,
  rect,
  run,
  scene,
  shape,
  shown,
  span,
  text,
  tokens,
  track,
  typed,
} from "svjeez";
import type { Child, Layers, Span, TextChild, Vec } from "svjeez";

import { mono, theme } from "../../../examples/theme";
import { chrome } from "./kit";

const desk = tokens({
  light: { wallStart: "#D9E7FB", wallEnd: "#DDF3E6", menuBar: "#FFFFFF" },
  dark: { wallStart: "#1B2748", wallEnd: "#173A36", menuBar: "#0D0F14" },
});

const PROMPT = "❯ ";

/** A command typed after its prompt, 90 keys a second. */
const command = (start: number, words: string) => {
  const keys = PROMPT.length + words.length;
  const when = span(start, keys / 90);

  return { keys, when, line: typed([run({ fill: theme.blue }, PROMPT), words], when) };
};

const install = command(0.6, "npx svjeez skill --install");
const list = command(install.when.end + 0.77, "ls .claude/skills/svjeez");

/** Line `i` of the output shows, after its command is typed. */
const printed = (typing: Span, i: number) => track(0).set(1, span(typing.end + 0.35 + i * 0.06));

/** Line `i` of the agent's transcript comes in. */
const said = (i: number) => span(list.when.end + 1.01 + i * 0.6, 0.3);

const step = (verb: string, what: string): TextChild => [
  run({ fill: theme.border }, "▸ "),
  run({ fill: theme.magenta }, verb.padEnd(6)),
  what,
];

interface Frame {
  readonly at: Vec;
  readonly size: Vec;
}

interface WindowProps extends Frame {
  readonly title: string;
  /** Where its content starts. */
  readonly inset: Vec;
}

interface Layout {
  readonly size: Vec;
  /** Whole seconds, so the caret and the spinner come round with the loop. */
  readonly duration: number;
  readonly menus: ReadonlyArray<string>;
  readonly terminal: Frame;
  readonly agent: Frame;
  readonly fontSize: number;
  /** What the agent says at the end, line by line. */
  readonly report: ReadonlyArray<string>;
  /** From the report down to the spinner. */
  readonly gap: number;
}

/**
 * A terminal installs the skill, and beside it an agent uses it to make a spinner. The menus and titles are in the
 * viewer's system font, as on a real desktop, so the scene names no fonts.
 */
export const desktop = ({
  size: [w, h],
  duration,
  menus,
  terminal,
  agent,
  fontSize,
  report,
  gap,
}: Layout) => {
  const advance = mono.measure(" ", fontSize);

  const appWindow = ({ at, size: [width, height], title, inset }: WindowProps, children: Child) =>
    group({ at }, [
      [18, 10, 4].map((grow, i) =>
        shape({
          key: `shadow${i}`,
          geometry: rect(width + 2 * grow, height + 2 * grow, { radius: 14 + grow }),
          at: [-grow, 8 - grow],
          fill: "#000000",
          opacity: 0.012 + i * 0.01,
        }),
      ),
      // chrome() draws its border inside its size, and this one is centered on the frame.
      group({ at: [-0.5, -0.5] }, chrome([width + 1, height + 1], title)),
      group({ at: inset, motion: exit(span(duration - 0.5, 0.5)) }, children),
    ]);

  /** Lines of type `lineHeight` ems apart, where "" is a blank one. */
  const rows = (
    lineHeight: number,
    lines: ReadonlyArray<TextChild>,
    motion?: (i: number) => Layers,
  ) =>
    lines.map(
      (line, i) =>
        line !== "" &&
        text(
          {
            key: `row${i}`,
            font: mono,
            size: fontSize,
            at: [0, ((i + 0.5) * lineHeight + 0.35) * fontSize],
            fill: theme.text,
            motion: motion?.(i),
          },
          line,
        ),
    );

  /** The caret's corner on a row of the terminal, `column` keys in. */
  const cell = (row: number, column: number): Vec => [
    column * advance,
    (row * 1.75 + 0.25) * fontSize,
  ];

  const caret = {
    geometry: rect(advance, 1.25 * fontSize),
    fill: theme.text,
    fillOpacity: 0.8,
  };

  // JetBrains Mono has no ✓.
  const tick = run(
    {
      font: font.system("ui-monospace", { fallback: ["Menlo", "monospace"] }),
      advances: [advance],
      fill: theme.green,
    },
    "✓",
  );

  const transcript = [
    [run({ fill: theme.blue }, "you"), "   make a loading spinner svg, 2s loop"],
    "",
    step("read", ".claude/skills/svjeez/SKILL.md"),
    step("write", "spinner.ts"),
    step("run", "svjeez frames spinner.ts --sheet"),
    step("look", "frames/sheet.png"),
    "",
    ...report.map((line, i) => [i === 0 ? tick : " ", ` ${line}`]),
  ];

  return scene(
    {
      size: [w, h],
      duration,
      title: "Agents write scenes too",
      desc: "On a desktop, a terminal installs the svjeez skill. Beside it an agent reads the skill, writes a scene, renders frames, looks at them and reports the result, and a small spinner it made turns.",
      theme: { ...theme, ...desk },
      still: duration - 1,
    },
    () => [
      shape({
        geometry: rect(w, h, { radius: 12 }),
        // The angle that keeps each band of color parallel to the other diagonal.
        fill: linear({
          angle: (Math.atan2(w, h) * 180) / Math.PI,
          stops: [desk.wallStart, desk.wallEnd],
        }),
      }),
      shape({
        geometry: rect(w, 30, { radius: [12, 12, 0, 0] }),
        fill: desk.menuBar,
        opacity: 0.72,
      }),
      shape({ geometry: rect(14, 14, { radius: 4 }), at: [18, 8], fill: theme.green }),
      text({ size: 13, weight: 700, at: [46, 20], fill: theme.text }, "Terminal"),
      menus.map((menu, i) =>
        text({ key: menu, size: 13, at: [116 + i * 58, 20], fill: theme.text }, menu),
      ),
      text({ size: 13, at: [w - 20, 20], anchor: "baseline-right", fill: theme.text }, "Wed 9:41"),
      appWindow({ ...terminal, title: "~/project, zsh", inset: [22, 58] }, [
        rows(1.75, [
          install.line,
          run(
            { fill: theme.border, opacity: printed(install.when, 0) },
            "installed the svjeez skills in",
          ),
          run({ fill: theme.border, opacity: printed(install.when, 1) }, ".claude/skills"),
          list.line,
          run({ opacity: printed(list.when, 0) }, "SKILL.md  examples  modules  reference.md"),
        ]),
        group(
          {
            at: track(cell(0, 0))
              .to(cell(0, install.keys), install.when, { curve: ease.steps(install.keys) })
              .set(cell(3, 0), span(list.when.start))
              .to(cell(3, list.keys), list.when, { curve: ease.steps(list.keys) }),
          },
          // One for typing, which holds steady, and one that blinks once it's over.
          [
            shape({ ...caret, opacity: shown([install.when, list.when], { fade: 0 }) }),
            shape({
              ...caret,
              opacity: track(1).set(0, span(0.5)).loop(1),
              motion: { opacity: track(0).set(1, span(list.when.end)) },
            }),
          ],
        ),
      ]),
      appWindow({ ...agent, title: "agent", inset: [20, 60] }, [
        rows(1.85, transcript, (i) => enter(said(i), { from: { offset: [0, 6] } })),
        group(
          {
            at: [0, transcript.length * 1.85 * fontSize + gap],
            // As soon as the frames are rendered, on line 4.
            motion: enter(span(said(4).end, 0.5), { from: { scale: 0.9 } }),
          },
          [
            shape({ geometry: rect(120, 84, { radius: 10 }), fill: theme.surface }),
            shape({
              geometry: circle(18),
              at: [60, 42],
              stroke: { paint: theme.raised, width: 5 },
            }),
            shape({
              geometry: circle(18),
              at: [60, 42],
              stroke: { paint: theme.blue, width: 5, cap: "round" },
              trim: [0, 0.28],
              rotate: track(0).to(360, span(0, 1), { curve: ease.linear }).loop(1),
            }),
          ],
        ),
      ]),
    ],
  );
};

export default desktop({
  size: [1032, 560],
  duration: 12,
  menus: ["Shell", "Edit", "View", "Window", "Help"],
  terminal: { at: [44, 64], size: [440, 290] },
  agent: { at: [516, 112], size: [472, 396] },
  fontSize: 12.5,
  report: ["The arc closes at 2s and the loop is seamless."],
  gap: 45,
});
