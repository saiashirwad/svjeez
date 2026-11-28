import { required } from "../../required.ts";
import { tex } from "@svjeez/math";
import { mermaid } from "@svjeez/mermaid";
import { center, grid, group, shape, text, ease, enter, morph, rect, span } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { dotMap, weekChart } from "./data";
import { ACCENTS, SHOTS, STAGE, mono, shown, theme } from "./kit";

const TILE: Vec = [530, 214];
const GAP = 20;
const TOP = STAGE.y + 26;
const beats = span(0.3, 0.4).cascade(4, 0.35);

const flow = mermaid(
  `flowchart LR
  push([push]) --> build[build]
  build --> test{tests pass?}
  test -->|yes| ship([ship])`,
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

const centered = (source: string): Vec => {
  const box = tex.measure(source, { size: TEX });

  return [TILE[0] / 2 - box.width / 2 - box.x, TILE[1] / 2 - 10 - box.height / 2 - box.y];
};

/** A thing centered in a tile above its label, scaled down to fit if it needs to. */
const fitToTile = ({ size }: { readonly size: Vec }, children: SceneElement): SceneElement =>
  center(
    { offset: [0, 16], width: TILE[0], height: TILE[1] - 40 },
    group({ scale: Math.min(1, (TILE[0] - 40) / size[0], (TILE[1] - 56) / size[1]) }, children),
  );

const tiles = [
  { label: "@svjeez/mermaid", body: fitToTile({ size: flow.size }, flow.node) },
  {
    label: "@svjeez/geo",
    body: fitToTile({ size: [400, 200] }, dotMap({ start: beats[1].start })),
  },
  {
    label: "@svjeez/math",
    body: morph(
      tex({ source: before, size: TEX, at: centered(before), fill: theme.text, colors }),
      tex({ source: after, size: TEX, at: centered(after), fill: theme.text, colors }),
      span(beats[2].start + 1, 1),
    ),
  },
  {
    label: "@svjeez/charts",
    body: group(
      { offset: [50, 22] },
      weekChart({ start: beats[3].start + 0.2, size: [TILE[0] - 90, TILE[1] - 70] }),
    ),
  },
];

export const montage = (): SceneElement => {
  const { duration } = SHOTS.montage;

  return group(
    group(
      { motion: shown(duration, 0) },
      center(
        { offset: [STAGE.x, TOP], width: STAGE.w },
        grid(
          { columns: 2, gap: GAP },
          tiles.map(({ label, body }, i) =>
            group(
              {
                width: TILE[0],
                height: TILE[1],
                motion: enter(required(beats[i]), {
                  from: { opacity: 0, offset: [0, 12] },
                  curve: ease.out,
                }),
              },
              [
                shape({
                  geometry: rect(TILE[0], TILE[1], { radius: 12 }),
                  fill: theme.surface,
                  stroke: { paint: theme.line, width: 1 },
                }),
                body,
                text(
                  {
                    font: mono,
                    size: 13,
                    letterSpacing: 0.6,
                    at: [16, TILE[1] - 14],
                    anchor: "baseline-left",
                    fill: theme.muted,
                  },
                  label,
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
};
