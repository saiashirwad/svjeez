import { group, stack, text, ease, enter, exit, span } from "svjeez";
import type { SceneElement } from "svjeez";
import { tag } from "./open";
import { W, geist, mono, theme } from "./kit";

/** Where the stage lands as a pill at the end, in the film's pixels. */
export const PILL = { x: W / 2, y: 112, w: 440, h: 64 } as const;

const rise = (at: number) =>
  enter(span(at, 0.5), { from: { opacity: 0, offset: [0, 14] }, curve: ease.out });

/** Shot 8, five and a half seconds: the stage has folded back into the tag; the name and how to get it come in under it. */
export const closeShot = (): SceneElement =>
  group([
    group({ at: [PILL.x, PILL.y], anchor: "center", motion: rise(1.3) }, tag({ size: 26 })),
    stack({ gap: 52, align: "center", at: [W / 2, 180], anchor: "top" }, [
      stack({ gap: 26, align: "center" }, [
        stack({ gap: 4, align: "center" }, [
          text(
            {
              font: geist,
              weight: 600,
              size: 112,
              letterSpacing: -5.6,
              fill: theme.text,
              motion: rise(2),
            },
            "svjeez",
          ),
          text(
            { font: geist, size: 34, letterSpacing: -0.8, fill: theme.muted, motion: rise(2.15) },
            "animated svgs your agent can write",
          ),
        ]),
        text(
          { font: mono, size: 17, fill: theme.muted, motion: rise(2.3) },
          "ts → one .svg · zero js · works in <img>",
        ),
      ]),
      text({ font: mono, size: 28, fill: theme.text, motion: rise(2.45) }, "npm i svjeez"),
    ]),
  ]);

/** Shot 6, three and a half seconds: what you write, and what you don't need. */
export const plainShot = (): SceneElement =>
  stack(
    {
      gap: 18,
      align: "center",
      at: [W / 2, 390],
      anchor: "center",
      motion: [
        enter(span(0.2, 0.5), { from: { opacity: 0, offset: [0, 16] }, curve: ease.out }),
        exit(span(3.05, 0.35), { to: { opacity: 0, offset: [0, -16] }, curve: ease.in }),
      ],
    },
    [
      text(
        { font: geist, weight: 600, size: 84, letterSpacing: -3.6, fill: theme.text },
        "plain TypeScript.",
      ),
      text(
        { font: geist, size: 40, letterSpacing: -1, fill: theme.muted, motion: rise(0.6) },
        "no JSX. no config.",
      ),
    ],
  );
