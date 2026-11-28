import {
  group,
  merge,
  moved,
  sequence,
  shape,
  stack,
  text,
  ease,
  enter,
  exit,
  rect,
  span,
} from "svjeez";
import type { Paint, SceneElement } from "svjeez";
import { CARD_SOURCE, Colors, STATS_WIDTH, stats } from "./demos";
import { DARK, LIGHT, SHOTS, STAGE, header, mono, shown, theme } from "./kit";
import { typedListing } from "./listing";

const PANEL = { x: 720, y: 136, w: STAGE.x + STAGE.w - 720, h: 206, gap: 18 } as const;
/** The grid's height: two rows of cards and a gap, each card its padding and two lines of text. */
const STATS_HEIGHT = 204;
const SCALE = Math.min((PANEL.w - 40) / STATS_WIDTH, (PANEL.h - 44) / STATS_HEIGHT);

/** When the code types in, the grid builds, the grid splits into two schemes, and the still comes in. */
const typing = span(0.3, 2.4);
const builds = 2.9;
const splits = 5.0;
const stills = 6.4;

/** The grid of cards in a panel, scaled to fit it. */
const inPanel = (children: SceneElement): SceneElement =>
  group(
    { offset: [20, (PANEL.h - STATS_HEIGHT * SCALE) / 2], scale: SCALE, origin: "own" },
    children,
  );

/** A panel pinned to one scheme's colors, whatever the viewer's, with the scheme's name in its corner. */
const schemePanel = ({
  colors,
  name,
  top,
}: {
  readonly colors: typeof LIGHT | typeof DARK;
  readonly name: string;
  readonly top: number;
}): SceneElement =>
  group(
    {
      offset: [PANEL.x, top],
      motion: enter(span(splits, 0.5), {
        from: { opacity: 0, offset: [0, top === PANEL.y ? 0 : -40] },
        curve: ease.out,
      }),
    },
    [
      shape({
        geometry: rect(PANEL.w, PANEL.h, { radius: 12 }),
        fill: colors.background,
        stroke: { paint: colors.strong, width: 1 },
      }),
      inPanel(
        Colors.provide(
          { surface: colors.surface, line: colors.strong, muted: colors.muted, text: colors.text },
          () => stats(),
        ),
      ),
      text(
        {
          font: mono,
          size: 13,
          letterSpacing: 1,
          at: [PANEL.w - 16, PANEL.h - 14],
          anchor: "baseline-right",
          fill: colors.muted,
        },
        name,
      ),
    ],
  );

/** The pill that says what a reduced-motion viewer gets. */
const still = (paint: Paint): SceneElement =>
  group(
    {
      offset: [PANEL.x, PANEL.y + 2 * PANEL.h + PANEL.gap + 22],
      motion: enter(span(stills, 0.45), { from: { opacity: 0, offset: [0, 8] }, curve: ease.out }),
    },
    stack(
      {
        direction: "row",
        gap: 12,
        align: "center",
        padding: [16, 12],
        radius: 10,
        fill: theme.surface,
        stroke: { paint: theme.line, width: 1 },
      },
      [
        shape({ geometry: merge(rect(4, 14), moved(rect(4, 14), [7, 0])), fill: paint }),
        text({ font: mono, size: 16, fill: theme.text }, "prefers-reduced-motion: one still frame"),
      ],
    ),
  );

/** Shot 4, ten seconds: a component, mapped into a grid; then the same grid in light and dark, and a still. */
export const composeShot = (): SceneElement => {
  const { duration } = SHOTS.compose;

  return group([
    sequence(
      { when: span(0, stills - 0.1) },
      header({ title: "compose with plain functions", duration: stills - 0.1 }),
    ),
    sequence(
      { when: span(stills, duration - stills) },
      header({ title: "dark mode and reduced motion: free", duration: duration - stills }),
    ),
    group({ motion: shown(duration, 0.2) }, [
      typedListing({
        name: "stats.ts",
        source: CARD_SOURCE,
        size: 13,
        lineHeight: 1.4,
        at: [STAGE.x, 136],
        typing,
      }),
      group(
        {
          offset: [PANEL.x, PANEL.y],
          motion: exit(span(splits + 0.2, 0.3), { to: { opacity: 0 } }),
        },
        [
          shape({
            geometry: rect(PANEL.w, PANEL.h, { radius: 12 }),
            fill: theme.surface,
            stroke: { paint: theme.line, width: 1 },
            motion: enter(span(builds - 0.3, 0.3), { from: { opacity: 0 } }),
          }),
          inPanel(stats((i) => builds + i * 0.12)),
        ],
      ),
      schemePanel({ colors: LIGHT, name: "LIGHT", top: PANEL.y }),
      schemePanel({ colors: DARK, name: "DARK", top: PANEL.y + PANEL.h + PANEL.gap }),
      still(theme.blue),
    ]),
  ]);
};
