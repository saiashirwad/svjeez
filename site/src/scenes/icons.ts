import { icon } from "@svjeez/icons";
import {
  bell,
  box,
  eye,
  heartFilled,
  moon,
  rocket,
  settings,
  sun,
  wifi,
} from "@svjeez/icons/tabler";
import { blur, ease, enter, exit, group, scene, span, text, track } from "svjeez";
import type { Child } from "svjeez";
import { theme } from "../../../examples/theme";
import { chrome } from "./kit";

const W = 504;
const H = 340;
const D = 8;

const CELL = W / 4;
const SIZE = 40;
const outline = { size: SIZE, stroke: { width: 1.75 } };

const heartbeat = [3, 5.4].reduce((t, start) => {
  const [beat, back, echo, settle] = span(start, 0.12).chain(0.16, 0.12, 0.3);

  return t.to(1.2, beat).to(1, back).to(1.14, echo).to(1, settle);
}, track(1));

/** Twelve swings in a second, each smaller than the one before. */
const ringing = span(3.6, 1)
  .distribute(12, 1 / 12)
  .reduce(
    (t, swing, i) => t.to((i % 2 ? 16 : -16) * (1 - (i + 1) / 12), swing, { curve: ease.linear }),
    track(0),
  );

/** How each icon arrives, `start` seconds in, by the word written under it. */
const arrivals = {
  draw: (start) =>
    icon({
      ...outline,
      icon: rocket,
      color: theme.blue,
      draw: (i) => track(0).to(1, span(start + i * 0.14, 0.55)),
    }),
  pop: (start) =>
    icon({
      icon: heartFilled,
      size: SIZE,
      color: theme.red,
      motion: [
        enter(span(start, 0.6), { from: { scale: 0 }, curve: ease.pop }),
        { scale: heartbeat },
      ],
    }),
  drop: (start) =>
    icon({
      ...outline,
      icon: box,
      color: theme.orange,
      motion: enter(span(start, 0.7), { from: { offset: [0, -56] }, curve: ease.pop }),
    }),
  spin: (start) =>
    icon({
      ...outline,
      icon: settings,
      color: theme.magenta,
      motion: [
        enter(span(start, 1), { from: { scale: 0.2, rotate: -270 } }),
        { rotate: track(0).to(120, span(start + 1, D - start - 1), { curve: ease.linear }) },
      ],
    }),
  focus: (start) =>
    icon({
      ...outline,
      icon: eye,
      color: theme.cyan,
      effects: [blur(track(8).to(0, span(start, 0.9)))],
      motion: enter(span(start, 0.9), { from: { scale: 1.5 } }),
    }),
  // An icon fades as one, so each bar is an icon of its own. The dot stays lit while the bars go dim.
  cascade: (start) =>
    wifi.paths.map((bar, i) =>
      icon({
        ...outline,
        icon: { ...wifi, paths: [bar] },
        color: theme.green,
        opacity: track(0)
          .to(1, span(start + i * 0.18, 0.2))
          .to(i ? 0.15 : 1, span(4.6, 0.25))
          .to(1, span(5 + i * 0.18, 0.2)),
      }),
    ),
  swap: (start) => [
    icon({
      ...outline,
      icon: sun,
      color: theme.yellow,
      motion: [
        enter(span(start, 0.6), { from: { scale: 0, rotate: -90 }, curve: ease.pop }),
        exit(span(4, 0.4), { to: { scale: 0, rotate: 90 }, curve: ease.in }),
      ],
    }),
    icon({
      ...outline,
      icon: moon,
      color: theme.magenta,
      motion: enter(span(4.3, 0.6), { from: { scale: 0, rotate: -90 }, curve: ease.pop }),
    }),
  ],
  ring: (start) =>
    icon({
      ...outline,
      icon: bell,
      color: theme.text,
      draw: (i) => track(0).to(1, span(start + i * 0.2, 0.5)),
      motion: { rotate: ringing },
    }),
} satisfies Record<string, (start: number) => Child>;

export default scene(
  {
    size: [W, H],
    duration: D,
    title: "Icons",
    desc: "Eight Tabler icons arrive in eight ways: a rocket draws on, a heart pops, a box drops, a gear spins in, an eye comes into focus, wifi bars cascade, a sun swaps for a moon and a bell draws on and rings.",
    theme,
    still: D - 1,
  },
  () =>
    group([
      chrome([W, H], "icons.ts"),
      group({ motion: exit(span(D - 0.5, 0.5)) }, [
        Object.entries(arrivals).map(([word, arrive], i) => {
          const start = 0.5 + i * 0.24;

          return group({ key: word, at: [(i % 4) * CELL + (CELL - SIZE) / 2, i < 4 ? 84 : 196] }, [
            arrive(start),
            text(
              {
                size: 12,
                at: [SIZE / 2, SIZE + 28],
                anchor: "baseline",
                fill: theme.border,
                motion: enter(span(start, 0.5)),
              },
              word,
            ),
          ]);
        }),
        text(
          {
            size: 12,
            at: [W / 2, H - 26],
            anchor: "baseline",
            fill: theme.border,
            motion: enter(span(2.8, 0.6), { from: { offset: [0, 6] } }),
          },
          "icon({ icon: rocket, color, draw: (i) => track(0).to(1, span(i * 0.14, 0.55)) })",
        ),
      ]),
    ]),
);
