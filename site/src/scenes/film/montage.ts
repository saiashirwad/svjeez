import { required } from "../../required.ts";
import { tex } from "@svjeez/math";
import { mermaid } from "@svjeez/mermaid";
import { code, ts } from "@svjeez/code";
import { center, group, picture, shape, stack, text, ease, enter, morph, rect, span } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { dotMap, weekChart } from "./data";
import { ACCENTS, SHOTS, STAGE, header, mono, shown, theme } from "./kit";
import { geistCode } from "./palette";
import { BOARD, PELICANS } from "./stills";

const TILE: Vec = [268, 246];
const WIDE: Vec = [2 * TILE[0] + 16, TILE[1]];
const GAP = 16;
const TOP = 136;
const beats = span(0.2, 0.4).cascade(7, 0.2);

const flow = mermaid(
  `flowchart LR
  push([push]) --> test{tests?}
  test -->|pass| ship([ship])`,
  {
    font: mono,
    textSize: 15,
    reveal: span(beats[0].start + 0.3, 0.25),
    colors: {
      background: theme.surface,
      text: theme.text,
      line: theme.faint,
      muted: theme.muted,
      accent: theme.blue,
      highlight: theme.pink,
      roles: {
        input: theme.blue,
        task: theme.purple,
        tool: theme.teal,
        output: theme.green,
        store: theme.purple,
        decision: theme.pink,
      },
    },
  },
);

const colors = { a: ACCENTS[0], b: ACCENTS[1], c: ACCENTS[2], x: ACCENTS[3] };
const [a, b, c, x] = ["a", "b", "c", "x"].map((v) => String.raw`\textcolor{${v}}{${v}}`);
const before = String.raw`${a}${x}^2 + ${b}${x} + ${c} = 0`;
const after = String.raw`${x} = \frac{-${b} \pm \sqrt{${b}^2 - 4${a}${c}}}{2${a}}`;
const TEX = 34;

/** Both forms of the equation, measured, so the morph can be scaled to fit the tile. */
const EQUATION = [before, after].map((source) => tex.measure(source, { size: TEX }));
const WIDEST = Math.max(...EQUATION.map(({ width }) => width));
const MATH = Math.min(1, (TILE[0] - 36) / WIDEST);

const centered = (source: string, i: number): Vec => {
  const box = EQUATION[i] ?? tex.measure(source, { size: TEX });

  return [-box.width / 2 - box.x, -box.height / 2 - box.y];
};

/** A thing centered in a tile above its label, scaled down to fit if it needs to. */
const fitToTile = (
  { size, tile = TILE }: { readonly size: Vec; readonly tile?: Vec },
  children: SceneElement,
): SceneElement =>
  center(
    { width: tile[0], height: tile[1] - 30 },
    group({ scale: Math.min(1, (tile[0] - 32) / size[0], (tile[1] - 56) / size[1]) }, children),
  );

const SNIPPET = `const sales = [12, 18, 31, 22];
const best = Math.max(...sales);
sales.map((n) => bar(n, best))`;

const tiles: ReadonlyArray<{
  readonly label: string;
  readonly body: SceneElement;
  readonly wide?: boolean;
}> = [
  { label: "@svjeez/mermaid", body: fitToTile({ size: flow.size }, flow.node) },
  {
    label: "@svjeez/geo",
    body: fitToTile({ size: [400, 200] }, dotMap({ start: beats[1].start })),
  },
  {
    label: "@svjeez/math",
    body: group({ offset: [TILE[0] / 2, (TILE[1] - 30) / 2], scale: MATH, origin: "own" }, [
      morph(
        tex({ source: before, size: TEX, at: centered(before, 0), fill: theme.text, colors }),
        tex({ source: after, size: TEX, at: centered(after, 1), fill: theme.text, colors }),
        span(beats[2].start + 0.8, 1),
      ),
    ]),
  },
  {
    label: "@svjeez/charts",
    body: group(
      { offset: [44, 22] },
      weekChart({ start: beats[3].start + 0.2, size: [TILE[0] - 64, TILE[1] - 84] }),
    ),
  },
  {
    label: "@svjeez/code",
    body: fitToTile(
      { size: [250, 70] },
      code({
        source: SNIPPET,
        lang: ts,
        font: mono,
        size: 12,
        palette: geistCode,
        typing: span(beats[4].start + 0.2, 1),
      }),
    ),
  },
  {
    label: "@svjeez/dom · filmed react",
    body: fitToTile(
      { size: [236, (236 * BOARD.height) / BOARD.width] },
      picture({ src: BOARD, width: 236 }),
    ),
  },
  {
    label: "one rig, four surfaces",
    wide: true,
    body: fitToTile(
      { size: [WIDE[0] - 32, ((WIDE[0] - 32) * PELICANS.height) / PELICANS.width], tile: WIDE },
      picture({ src: PELICANS, width: WIDE[0] - 32 }),
    ),
  },
];

const tileOf = ({ label, body, wide = false }: (typeof tiles)[number], i: number): SceneElement => {
  const [w, h] = wide ? WIDE : TILE;

  return group(
    {
      width: w,
      height: h,
      motion: enter(required(beats[i]), { from: { opacity: 0, offset: [0, 12] }, curve: ease.out }),
    },
    [
      shape({
        geometry: rect(w, h, { radius: 12 }),
        fill: theme.surface,
        stroke: { paint: theme.line, width: 1 },
      }),
      body,
      text(
        {
          font: mono,
          size: 13,
          letterSpacing: 0.4,
          at: [14, h - 14],
          anchor: "baseline-left",
          fill: theme.muted,
        },
        label,
      ),
    ],
  );
};

/** Shot 5, six and a half seconds: the same factories draw diagrams, maps, math, charts, code, a filmed app and a rig. */
export const montage = (): SceneElement => {
  const { duration } = SHOTS.breadth;

  return group([
    header({ title: "one API, any picture", duration }),
    group(
      { motion: shown(duration, 0) },
      stack({ gap: GAP, offset: [STAGE.x, TOP] }, [
        stack({ direction: "row", gap: GAP }, tiles.slice(0, 4).map(tileOf)),
        stack(
          { direction: "row", gap: GAP },
          tiles.slice(4).map((tile, i) => tileOf(tile, i + 4)),
        ),
      ]),
    ),
  ]);
};
