import { readFileSync } from "node:fs";
import { code, codeLayout, ts } from "@svjeez/code";
import type { Palette } from "@svjeez/code";
import {
  alpha,
  enter,
  exit,
  group,
  morph,
  rect,
  scene,
  shape,
  shown,
  text,
  timeline,
} from "svjeez";
import type { Vec } from "svjeez";
import { emitSvg } from "svjeez/render";
import { blip, pivot } from "../blip";
import { mono, theme } from "../theme";
import { boing, flash, flip, glance, HOP, kick } from "./moves";
import blipHops, { hop } from "./scene";

const SIZE: Vec = [1200, 675];
const LEFT = 64;
const MIDDLE = SIZE[1] / 2;

/** Two hops for each edit, so Blip takes it on as a hop starts. */
const EDIT = 2 * HOP;

/** Blip goes on flipping while the file its code makes takes the code's place, and then it all starts over. */
const t = timeline({
  hop: EDIT,
  stretch: EDIT,
  glow: EDIT,
  look: EDIT,
  feet: EDIT,
  flip: { code: EDIT, file: EDIT },
  again: HOP,
});

const file = readFileSync(new URL("./scene.ts", import.meta.url), "utf8");

/** The code with every edit in: scene.ts from `hop` on. */
const finished = file.slice(file.indexOf("const hop")).replace("// oxfmt-ignore\n", "").trimEnd();

/** The code before the flip, with the first `count` of the lines that follow `body`. */
const written = (count: number) =>
  finished
    .replace("[{ offset: hop }, flip()]", "{ offset: hop }")
    .split("\n")
    .toSpliced(6 + count, 4 - count)
    .join("\n");

const body = { offset: hop.loop(HOP) };
const stretch = boing();
const glow = flash();
const look = glance();
const feet = kick();

/** The line each edit writes, and what Blip does from then on. */
const edits = [
  { when: t.stretch, line: "stretch: boing(),", moves: { body, stretch } },
  { when: t.glow, line: "glow: flash(),", moves: { body, stretch, glow } },
  { when: t.look, line: "look: glance(),", moves: { body, stretch, glow, look } },
  { when: t.feet, line: "feet: kick(),", moves: { body, stretch, glow, look, feet } },
  {
    when: t.flip,
    line: "body: [{ offset: hop }, flip()],",
    moves: { body: [body, flip()], stretch, glow, look, feet },
  },
];

const palette: Palette = {
  plain: theme.text,
  comment: theme.muted,
  punctuation: theme.muted,
  keyword: theme.magenta,
  string: theme.text,
  number: theme.orange,
  constant: theme.orange,
  variable: theme.text,
  function: theme.blue,
  type: theme.text,
  attribute: theme.text,
  tag: theme.text,
  inserted: theme.text,
  deleted: theme.text,
};

const style = { font: mono, size: 26, lineHeight: 46 / 26 } as const;
const layout = codeLayout(finished, { ...style, at: [LEFT, MIDDLE], anchor: [0, 0.5] });

/**
 * One version of the code, its lines keyed by their text, so an edit slides the lines it keeps. `copy` keys the code that
 * starts over apart from the code that left, or its lines would slide in from where they were.
 */
const listing = (source: string, copy = "") =>
  code({
    ...style,
    lang: ts,
    palette,
    at: layout.origin,
    keys: source.split("\n").map((line) => copy + line),
    source,
  });

/** Where text comes in from and goes out to. */
const below = { opacity: 0, offset: [0, 10] } as const;
const above = { opacity: 0, offset: [0, -10] } as const;

export default scene(
  {
    fonts: { sans: mono },
    size: SIZE,
    timeline: t,
    title: "Blip",
    desc: "A short svjeez scene makes Blip, the svjeez mascot, hop. Each line of code changes what Blip does: five edits add squash and stretch, a flashing bulb, darting eyes, kicking feet and a flip, and Blip does each at once. The scene compiles to one animated SVG with no JavaScript.",
    theme,
    still: t.flip.at(1),
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: theme.background }),
    pivot({ around: [104, 134], at: [940, MIDDLE], motion: { scale: 1.9 } }, [
      group({ opacity: shown([t.hop, t.again], { fade: 0 }) }, blip({ body })),
      edits.map(({ when, moves }) => group({ opacity: shown(when, { fade: 0 }) }, blip(moves))),
    ]),
    edits.map(({ when, line }) => {
      const { x, y, width, height } = layout.find(line);

      return shape({
        geometry: rect(width + 28, height - 8, { radius: 6 }),
        at: [x - 14, y + 4],
        fill: alpha(theme.blue, 0.2),
        opacity: shown(when.at(0, EDIT), { fade: 0.4 }),
      });
    }),
    morph.between(
      [
        ...[0, 1, 2, 3, 4].map((count) => listing(written(count))),
        listing(finished),
        listing(""),
        listing(written(0), "again: "),
      ],
      [...edits.map(({ when }) => when), t.flip.file, t.again].map((when) => when.at(0, 0.4)),
      { enter: below, exit: above },
    ),
    text(
      {
        size: 32,
        at: [LEFT, MIDDLE],
        anchor: "left",
        fill: theme.text,
        motion: [
          enter(t.flip.file.at(0.2, 0.4), { from: below }),
          exit(t.flip.file.at(-0.3), { to: above }),
        ],
      },
      `scene.svg · ${(emitSvg(blipHops).length / 1024).toFixed(1)} KB · 0 lines of JS`,
    ),
  ],
);
