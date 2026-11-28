import { group, run, stack, text, ease, enter, exit, span } from "svjeez";
import type { SceneElement } from "svjeez";
import { ACCENTS, H, STAGE, W, geist, mono, theme } from "./kit";

/** The tag the film lives in, each part in one of the four colors. */
export const tag = ({ size }: { readonly size: number }): SceneElement =>
  text({ font: mono, size, fill: theme.text }, [
    run({ fill: ACCENTS[0] }, "<img"),
    run({ fill: ACCENTS[1] }, " src="),
    run({ fill: ACCENTS[2] }, '"film.svg"'),
    run({ fill: ACCENTS[3] }, " />"),
  ]);

/** Shot 1, five seconds: the tag sits alone, opens into the stage, and the stage says what you are watching. */
export const openShot = (): SceneElement =>
  group([
    group(
      {
        at: [W / 2, H / 2],
        anchor: "center",
        motion: [
          enter(span(0.2, 0.6), { from: { opacity: 0, scale: 0.94 }, curve: ease.out }),
          exit(span(1.4, 0.45), { to: { opacity: 0, scale: 1.25 }, curve: ease.in }),
        ],
      },
      tag({ size: 48 }),
    ),
    stack(
      {
        gap: 14,
        align: "center",
        at: [W / 2, STAGE.y + STAGE.h / 2],
        anchor: "center",
        motion: [
          enter(span(2.5, 0.6), { from: { opacity: 0, offset: [0, 18] }, curve: ease.out }),
          exit(span(4.55, 0.4), { to: { opacity: 0, offset: [0, -18] }, curve: ease.in }),
        ],
      },
      [
        text(
          { font: geist, weight: 600, size: 76, letterSpacing: -3.4, fill: theme.text },
          "this whole film is one svg",
        ),
        text(
          {
            font: geist,
            size: 30,
            letterSpacing: -0.4,
            fill: theme.muted,
            motion: enter(span(2.75, 0.6), {
              from: { opacity: 0, offset: [0, 12] },
              curve: ease.out,
            }),
          },
          "compiled from ts, zero js inside",
        ),
      ],
    ),
  ]);
