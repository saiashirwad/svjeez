import { required } from "../../required.ts";
import { group, run, stack, text, ease, enter } from "svjeez";
import type { Paint, SceneElement, Span, Vec } from "svjeez";
import { mono, theme } from "./kit";

export interface BadgeRow {
  /** The file, in the muted color. */
  readonly name: string;
  readonly value: string;
  readonly paint?: Paint;
}

/** A box of measured facts, a row each, a file's name before its number; it lifts in at `when`. */
export const badge = ({
  at,
  width,
  when,
  rows,
}: {
  readonly at: Vec;
  readonly width: number;
  readonly when: Span;
  readonly rows: ReadonlyArray<BadgeRow>;
}): SceneElement => {
  const name = Math.max(...rows.map((row) => row.name.length));

  return group(
    {
      offset: at,
      motion: enter(when, { from: { opacity: 0, offset: [0, 10] }, curve: ease.out }),
    },
    stack(
      {
        gap: 10,
        width,
        padding: [20, 16],
        radius: 10,
        fill: theme.surface,
        stroke: { paint: theme.line, width: 1 },
      },
      rows.map((row, i) =>
        text(
          {
            font: mono,
            size: 17,
            fill: theme.text,
            motion: enter(when.shift(0.25 + i * 0.35), {
              from: { opacity: 0 },
              curve: ease.out,
            }),
          },
          [
            run({ fill: theme.muted }, required(row.name).padEnd(name + 3)),
            run({ fill: row.paint ?? theme.text }, row.value),
          ],
        ),
      ),
    ),
  );
};
