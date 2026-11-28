import { group, merge, moved, shape, text, rect, span } from "svjeez";
import type { SceneElement } from "svjeez";
import { BLIP } from "../blip";
import { session } from "./session";
import type { Call } from "./session";
import { SHOTS, STAGE, mono, shown, theme } from "./kit";

const PROMPT = "animate our cache hit/miss flow for the readme";

const CALLS: ReadonlyArray<Call> = [
  { tool: "Read", input: "skills/svjeez/SKILL.md", result: "read 299 lines" },
  { tool: "Write", input: "docs/cache-flow.ts", result: "wrote 31 lines" },
  { tool: "Bash", input: "svjeez check docs/cache-flow.ts", result: "0 issues" },
  {
    tool: "Bash",
    input: "svjeez frames docs/cache-flow.ts --sheet",
    result: "6 frames and sheet.png",
  },
  { tool: "Read", input: "frames/sheet.png", result: "the miss path reads clearly; leaving it" },
];

const REPLY = "wrote docs/cache-flow.svg (18 KB) and linked it in the readme";

const SIZE = [STAGE.w - 60, STAGE.h] as const;
const typing = span(0.9, 1.1);
const steps = span(2.6, 0.25).cascade(CALLS.length + 1, 0.95);

/** Blip in pixels, for the session's header: a row per line, a letter per pixel. */
const SPRITE = [
  "     yy     ",
  "      s     ",
  "   yyyyyy   ",
  "  yyyyyyyy  ",
  " yyeyyyyeyy ",
  " yyyyyyyyyy ",
  " yyyyyyyyyy ",
  " bbbbbbbbbb ",
  "  f      f  ",
];

const PIXEL = 5;

/** Each letter of the sprite and the color it stands for. */
const INK = new Map([
  ["y", BLIP.yellow],
  ["s", BLIP.stem],
  ["e", BLIP.ink],
  ["b", BLIP.belly],
  ["f", BLIP.foot],
]);

const sprite = (): SceneElement =>
  group(
    [...INK].map(([letter, fill]) =>
      shape({
        geometry: merge(
          ...SPRITE.flatMap((row, y) =>
            Array.from(row).flatMap((pixel, x) =>
              pixel === letter ? [moved(rect(PIXEL, PIXEL), [x * PIXEL, y * PIXEL])] : [],
            ),
          ),
        ),
        fill,
      }),
    ),
  );

/** What a session opens with: who, which model, and where. */
const banner = (): SceneElement =>
  group({ offset: [24, 56] }, [
    sprite(),
    group({ offset: [84, 14] }, [
      text(
        { font: mono, size: 16, at: [0, 0], anchor: "baseline-left", fill: theme.text },
        "Claude Code",
      ),
      text(
        { font: mono, size: 15, at: [0, 21], anchor: "baseline-left", fill: theme.muted },
        "Opus 5.5 · Claude Max",
      ),
      text(
        { font: mono, size: 15, at: [0, 42], anchor: "baseline-left", fill: theme.muted },
        "~/acme/cache",
      ),
    ]),
  ]);

export const claudeSlide = (): SceneElement =>
  group(
    { motion: shown(SHOTS.claude.duration, 0.1) },
    session(
      {
        at: [STAGE.x + 30, STAGE.y],
        size: SIZE,
        title: "claude",
        prompt: PROMPT,
        calls: CALLS,
        reply: REPLY,
        typing,
        steps,
        top: 140,
        placeholder: "explain this codebase",
      },
      banner(),
    ),
  );

export const CLAUDE = { steps, duration: SHOTS.claude.duration } as const;
