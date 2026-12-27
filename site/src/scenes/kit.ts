import { circle, group, line, rect, shape, text } from "svjeez";
import type { Paint, SceneElement, Vec } from "svjeez";
import { theme } from "../../../examples/theme";

/**
 * The window every card on the home page is drawn in: traffic lights and a title bar `bar` tall. The page adds the
 * shadow, so the canvas stays clear around it. A mono title names a file or a shell; the scene needs a `mono` font role.
 */
export const chrome = (
  [w, h]: Vec,
  title: string,
  { bar = 40, mono = false }: { readonly bar?: number; readonly mono?: boolean } = {},
): SceneElement =>
  group([
    shape({
      geometry: rect(w - 1, h - 1, { radius: 12 }),
      at: [0.5, 0.5],
      fill: theme.background,
      stroke: { paint: theme.raised, width: 1 },
    }),
    shape({
      geometry: line([0.5, bar + 0.5], [w - 0.5, bar + 0.5]),
      stroke: { paint: theme.surface, width: 1 },
    }),
    [theme.red, theme.yellow, theme.green].map((fill, i) =>
      shape({
        key: `light${i}`,
        geometry: circle(5.5),
        at: [bar / 2 + 0.5 + i * 18, bar / 2 + 0.5],
        fill,
      }),
    ),
    text(
      {
        ...(mono && { font: "mono" }),
        size: 12,
        at: [w / 2, bar / 2 + 4.5],
        anchor: "baseline",
        fill: theme.muted,
      },
      title,
    ),
  ]);

interface SkeletonProps {
  readonly at: Vec;
  readonly widths: ReadonlyArray<number>;
  readonly gap?: number;
  readonly height?: number;
  readonly fill?: Paint;
}

/** Gray bars standing in for lines of text, `gap` from one to the next. */
export const skeleton = ({
  at,
  widths,
  gap = 16,
  height = 7,
  fill = theme.raised,
}: SkeletonProps): SceneElement =>
  group(
    { at },
    widths.map((width, i) =>
      shape({
        key: `line${i}`,
        geometry: rect(width, height, { radius: height / 2 }),
        at: [0, i * gap],
        fill,
      }),
    ),
  );
