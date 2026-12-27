import { circle, group, rect, run, shape, span, text, tokens, track, typed } from "svjeez";
import { blip, GROUND, pivot } from "../blip";
import { mono, theme } from "../theme";
import { C, rise } from "./kit";

export const termDuration = 8.15;
const command = tokens({ light: { command: "#A84200" }, dark: { command: "#FF9F0A" } }).command;
const request = span(0.85, 1.9);
const actions = [
  ["Read", "skills/svjeez/SKILL.md", "Use the scene API and check the rendered frames."],
  ["Write", "launch.ts", "Draw an orbit and a wave."],
  ["Bash", "svjeez frames launch.ts --sheet", "Checked the timing across six frames."],
  ["Bash", "svjeez svg launch.ts --out launch.svg", "Saved launch.svg"],
] as const;
const style = { font: mono, size: 20, anchor: "baseline-left", fill: C.text } as const;

export const terminalShot = group({ at: [140, 80], motion: rise(0) }, [
  shape({
    geometry: rect(1000, 560, { radius: 14 }),
    fill: C.surface,
    stroke: { paint: C.hairline, width: 1 },
  }),
  [theme.red, theme.yellow, theme.green].map((fill, i) =>
    shape({ key: i, geometry: circle(6), at: [26 + i * 20, 25], fill }),
  ),
  text(
    { ...style, size: 15, at: [500, 31], anchor: "baseline", fill: C.soft },
    "~/launch — claude",
  ),
  shape({ geometry: rect(1000, 1), at: [0, 50], fill: C.hairline }),
  text({ ...style, at: [40, 102] }, [run({ fill: command }, "Claude Code"), "  ~/launch"]),
  pivot(
    { around: GROUND, at: [915, 145], motion: { scale: 0.48 } },
    blip({ blinks: [1.9, 4.7, 6.9] }),
  ),
  text({ ...style, at: [40, 150] }, ["❯ ", typed("Make our launch page pop with svjeez", request)]),
  actions.map(([action, target, result], i) =>
    group({ key: i, at: [40, 225 + i * 87], motion: rise(request.end + 0.2 + i * 1.1, 0.25, 8) }, [
      text(style, [run({ fill: C.soft }, "● "), run({ fill: command }, action), "  ", target]),
      text(
        {
          ...style,
          at: [26, 32],
          size: 17,
          fill: C.soft,
          opacity: track(0).to(1, span(request.end + 0.65 + i * 1.1, 0.2)),
        },
        result,
      ),
    ]),
  ),
]);
