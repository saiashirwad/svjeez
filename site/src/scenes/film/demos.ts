/**
 * The scenes the film shows an agent writing, each twice: as the source on screen, and as the same code run here, so
 * what plays beside a listing is what that listing draws and every number on a badge is measured from a real build.
 * Keep each source and its code in step.
 */
import {
  arrow,
  center,
  component,
  context,
  enter,
  grid,
  group,
  rect,
  ref,
  scene,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import type { Paint, SceneElement } from "svjeez";
import { check, emitSvg } from "svjeez/render";
import { bytesOf, changedLines, linesOf } from "./measure";
import { geist, mono, theme } from "./kit";

/* Shot 2: the scene the agent writes for the prompt. */

export const CACHE_SOURCE = `import { arrow, center, enter, group, ref, scene } from "svjeez";
import { span, stack, text, track } from "svjeez";
import { mono, theme } from "./theme";

const [app, cache, db] = [ref(), ref(), ref()];
const flows = [
  ["get", app.right, cache.left, theme.blue],
  ["miss", cache.right, db.left, theme.pink],
  ["fill", db.bottom, cache.side("bottom", 0.7), theme.purple],
  ["hit", cache.side("bottom", 0.3), app.bottom, theme.green],
] as const;
const label = { font: mono, size: 20, fill: theme.text };
const at = (i: number) => span(1 + i * 0.6, 0.5);

const flow = () => group([
  center({ width: 560, height: 340 }, stack({ gap: 120, align: "center" }, [
    stack({ direction: "row", gap: 110 },
      Object.entries({ app, cache, db }).map(([name, ref], i) =>
        stack({ ref, padding: 20, radius: 10, fill: theme.surface,
          stroke: { paint: theme.faint, width: 1 },
          motion: enter(span(i * 0.2, 0.4)) }, text(label, name)))),
    stack({ direction: "row", gap: 28 }, flows.map(([name, , , paint], i) =>
      text({ ...label, fill: paint, motion: enter(at(i)) }, \`→ \${name}\`))),
  ])),
  flows.map(([, from, to, paint], i) => arrow({ from, to, inset: 6,
    bend: i > 1 ? -0.45 : 0, stroke: { paint, width: 2.5 },
    draw: track(0).to(1, at(i)) })),
]);

export default scene({ size: [560, 340], title: "Cache flow", theme,
  duration: 4, loop: false }, flow);`;

const [app, cache, db] = [ref(), ref(), ref()];
const flows = [
  ["get", app.right, cache.left, theme.blue],
  ["miss", cache.right, db.left, theme.pink],
  ["fill", db.bottom, cache.side("bottom", 0.7), theme.purple],
  ["hit", cache.side("bottom", 0.3), app.bottom, theme.green],
] as const;
const label = { font: mono, size: 20, fill: theme.text };
const at = (i: number) => span(1 + i * 0.6, 0.5);

export const CACHE_SIZE = [560, 340] as const;
export const CACHE_LENGTH = 4;

/** What the cache scene draws, 560 by 340 from its own [0, 0], playing from 0 to 4 seconds. */
export const cacheFlow = (): SceneElement =>
  group([
    center(
      { width: 560, height: 340 },
      stack({ gap: 120, align: "center" }, [
        stack(
          { direction: "row", gap: 110 },
          Object.entries({ app, cache, db }).map(([name, handle], i) =>
            stack(
              {
                ref: handle,
                padding: 20,
                radius: 10,
                fill: theme.surface,
                stroke: { paint: theme.faint, width: 1 },
                motion: enter(span(i * 0.2, 0.4)),
              },
              text(label, name),
            ),
          ),
        ),
        stack(
          { direction: "row", gap: 28 },
          flows.map(([name, , , paint], i) =>
            text({ ...label, fill: paint, motion: enter(at(i)) }, `→ ${name}`),
          ),
        ),
      ]),
    ),
    flows.map(([, from, to, paint], i) =>
      arrow({
        from,
        to,
        inset: 6,
        bend: i > 1 ? -0.45 : 0,
        stroke: { paint, width: 2.5 },
        draw: track(0).to(1, at(i)),
      }),
    ),
  ]);

const cacheScene = scene(
  { size: [560, 340], title: "Cache flow", theme, duration: CACHE_LENGTH, loop: false },
  cacheFlow,
);

const cacheSvg = emitSvg(cacheScene);
const cacheCheck = check(cacheScene).problems;

/** The cache scene measured: its source and the SVG it compiles to, and what `svjeez check` finds in it. */
export const CACHE = {
  source: { lines: linesOf(CACHE_SOURCE), bytes: bytesOf(CACHE_SOURCE) },
  svg: { lines: linesOf(cacheSvg), bytes: bytesOf(cacheSvg) },
  errors: cacheCheck.filter(({ severity }) => severity === "error").length,
  warnings: cacheCheck.filter(({ severity }) => severity === "warning").length,
} as const;

/* Shot 3: a scene driven by one array, edited by one value. */

export const SALES_BEFORE = [12, 18, 9, 22] as const;
export const SALES_AFTER = [12, 18, 31, 22] as const;

/** The sales scene's file, with these numbers in its first line of code. */
export const salesSource = (sales: ReadonlyArray<number>): string =>
  `const sales = [${sales.join(", ")}];
const best = Math.max(...sales);
const total = sales.reduce((a, b) => a + b, 0);
const label = { font: mono, size: 18, fill: theme.text };

export default scene({ size: [440, 380], title: "Sales", theme,
  duration: 1 }, () =>
  center({ width: 440, height: 380 }, stack({ gap: 20 }, [
    stack({ direction: "row", gap: 28, align: "end" },
      sales.map((n, i) =>
        stack({ gap: 10, align: "center", key: \`q\${i}\` }, [
          text({ ...label, key: "n" }, \`\${n}k\`),
          shape({ key: "bar", geometry: rect(64, n * 8),
            fill: n === best ? theme.blue : theme.strong }),
          text({ ...label, fill: theme.muted, key: "q" }, \`Q\${i + 1}\`),
        ]),
      ),
    ),
    text({ ...label, key: "total" }, \`total \${total}k\`),
  ])),
);`;

export const SALES_SIZE = [440, 380] as const;

/** What the sales scene draws for these numbers, 440 by 380 from its own [0, 0]. */
export const salesChart = (sales: ReadonlyArray<number>): SceneElement => {
  const best = Math.max(...sales);
  const total = sales.reduce((a, b) => a + b, 0);
  const label = { font: mono, size: 18, fill: theme.text };

  return center(
    { width: SALES_SIZE[0], height: SALES_SIZE[1] },
    stack({ gap: 20 }, [
      stack(
        { direction: "row", gap: 28, align: "end" },
        sales.map((n, i) =>
          stack({ gap: 10, align: "center", key: `q${i}` }, [
            text({ ...label, key: "n" }, `${n}k`),
            shape({
              key: "bar",
              geometry: rect(64, n * 8),
              fill: n === best ? theme.blue : theme.strong,
            }),
            text({ ...label, fill: theme.muted, key: "q" }, `Q${i + 1}`),
          ]),
        ),
      ),
      text({ ...label, key: "total" }, `total ${total}k`),
    ]),
  );
};

const salesSvg = (sales: ReadonlyArray<number>): string =>
  emitSvg(scene({ size: [440, 380], title: "Sales", theme, duration: 1 }, () => salesChart(sales)));

/** How many lines the one-value edit changes in the source, and in the SVG it compiles to. */
export const SALES_DIFF = {
  source: changedLines(salesSource(SALES_BEFORE), salesSource(SALES_AFTER)),
  svg: changedLines(salesSvg(SALES_BEFORE), salesSvg(SALES_AFTER)),
} as const;

/* Shot 4: a component, mapped into a grid. */

export const CARD_SOURCE = `const card = component({
  name: "Card",
  render: ({ label, value }: Stat) =>
    stack({ padding: 16, gap: 6, width: 150, radius: 12,
      fill: theme.surface, stroke: { paint: theme.line, width: 1 } }, [
      text({ font: mono, size: 14, fill: theme.muted }, label),
      text({ font: geist, size: 28, fill: theme.text }, value),
    ]),
});

const stats = [
  { label: "p50", value: "42 ms" },
  { label: "p95", value: "180 ms" },
  { label: "errors", value: "0.02%" },
  { label: "uptime", value: "99.99%" },
  { label: "deploys", value: "14" },
  { label: "hit rate", value: "93%" },
];

export default scene({ size: [520, 220], title: "Stats", theme }, () =>
  grid({ columns: 3, gap: 16 }, stats.map((stat) => card(stat))),
);`;

interface Stat {
  readonly label: string;
  readonly value: string;
}

export const STATS: ReadonlyArray<Stat> = [
  { label: "p50", value: "42 ms" },
  { label: "p95", value: "180 ms" },
  { label: "errors", value: "0.02%" },
  { label: "uptime", value: "99.99%" },
  { label: "deploys", value: "14" },
  { label: "hit rate", value: "93%" },
];

/** The card's colors: the film's theme, unless a panel pins them to one scheme. */
export const Colors = context<{
  readonly surface: Paint;
  readonly line: Paint;
  readonly muted: Paint;
  readonly text: Paint;
}>({ surface: theme.surface, line: theme.line, muted: theme.muted, text: theme.text });

export const card = component({
  name: "Card",
  render: ({ label, value }: Stat) => {
    const colors = Colors.read();

    return stack(
      {
        padding: 16,
        gap: 6,
        width: 150,
        radius: 12,
        fill: colors.surface,
        stroke: { paint: colors.line, width: 1 },
      },
      [
        text({ font: mono, size: 14, fill: colors.muted }, label),
        text({ font: geist, size: 28, fill: colors.text }, value),
      ],
    );
  },
});

/** The grid of cards, each card entering at its own time. */
export const stats = (enters?: (i: number) => number): SceneElement =>
  grid(
    { columns: 3, gap: 16 },
    STATS.map((stat, i) =>
      enters
        ? group(
            { motion: enter(span(enters(i), 0.4), { from: { opacity: 0, scale: 0.85 } }) },
            card(stat),
          )
        : card(stat),
    ),
  );

/** How wide the grid of cards is: three cards and two gaps. */
export const STATS_WIDTH = 3 * 150 + 2 * 16;
