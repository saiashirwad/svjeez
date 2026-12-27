import {
  align,
  alpha,
  arc,
  blur,
  circle,
  ease,
  grid,
  group,
  mix,
  path,
  rect,
  scene,
  shadow,
  shape,
  span,
  text,
  track,
  wiggle,
} from "svjeez";
import type { Child, Color, SceneElement } from "svjeez";
import { displace } from "svjeez/fx";
import { mono, theme } from "../theme";

const focus = text(
  {
    size: 40,
    at: [0, 14],
    anchor: "baseline",
    fill: theme.blue,
    opacity: track(0).to(1, span(0.4, 0.9)).to(0, span(6.4, 0.9)),
    effects: [blur(track(10).to(0, span(0.4, 0.9)).to(10, span(6.4, 0.9)))],
  },
  "Blur",
);

const jitter = shape({
  geometry: rect(68, 68, { radius: 8 }),
  anchor: "center",
  fill: theme.orange,
  motion: wiggle({ offset: [3, 3], rotate: 8 }, { seed: "jitter", rate: 12, curve: ease.hold }),
});

const drift = shape({
  geometry: circle(30),
  fill: theme.magenta,
  scale: track(0.97)
    .to(1.06, span(0.6, 0.6), { curve: ease.inOut })
    .to(0.97, span(1.2, 1.8), { curve: ease.inOut })
    .loop(3),
  motion: wiggle(
    { offset: [14, 10] },
    { seed: 135_189_911, rate: 1.5, period: 3, curve: ease.inOut },
  ),
});

const pen = { paint: theme.orange, width: 3, cap: "round", join: "round" } as const;

/** A displace() keeps one seed, so the line boils by swapping four copies, an eighth of a second each. */
const sketch = [1, 2, 3, 4].map((seed, i) =>
  group(
    {
      at: [-100, -78],
      opacity: track(1)
        .set(0, span(1 / 8))
        .loop(4 / 8, { phase: -i / 8 }),
      effects: [displace({ scale: 5, frequency: 0.04, octaves: 2, seed })],
    },
    [
      shape({
        geometry: path.parse("M40 120V70L100 30L160 70V120Z"),
        stroke: pen,
        draw: track(0).to(1, span(0.3, 1.2)),
      }),
      shape({
        geometry: path.parse("M85 120V90H115V120"),
        stroke: pen,
        draw: track(0).to(1, span(1.2, 0.6)),
      }),
    ],
  ),
);

const neon = text(
  {
    size: 44,
    at: [0, 16],
    anchor: "baseline",
    fill: theme.magenta,
    effects: [shadow({ color: theme.magenta, blur: 4 })],
    motion: wiggle({ opacity: 0.8 }, { seed: "flicker", rate: 14, curve: ease.hold }),
  },
  "Open",
);

const spinner = [
  shape({
    geometry: arc({ radius: 34, sweep: 118 }),
    stroke: { paint: theme.blue, width: 6, cap: "round" },
    rotate: track(0).to(360, span(0, 1.5), { curve: ease.linear }).loop(1.5),
  }),
  shape({
    geometry: circle(7),
    fill: theme.orange,
    scale: track(1)
      .to(1.6, span(0, 0.375), { curve: ease.inOut })
      .to(1, span(0.375, 0.375), { curve: ease.inOut })
      .loop(0.75),
  }),
];

/** A tinted card with its label in the corner. The effect is drawn around [0, 0], which sits just above the middle. */
const tile = (label: string, tint: Color, effect: Child): SceneElement =>
  group({ width: 280, height: 216 }, [
    shape({
      geometry: rect(280, 216, { radius: 8 }),
      fill: mix(theme.surface, tint, 0.1),
      stroke: { paint: alpha(tint, 0.4) },
    }),
    group({ at: [140, 93.7], origin: "own", scale: 1.15 }, effect),
    text({ size: 12, at: [16, 200], fill: theme.muted }, label),
  ]);

export default scene(
  {
    fonts: { sans: mono },
    size: [960, 540],
    duration: 8,
    title: "Motion effects",
    desc: "Six tiles: a word that blurs in and out, a jittering square, a drifting orb, a hand-drawn boiling sketch, a flickering neon sign, and a looping spinner.",
    theme,
    still: 4,
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: theme.background }),
    align(
      grid({ columns: 3, gap: 12 }, [
        tile("Blur in and out", theme.blue, focus),
        tile("Jitter", theme.orange, jitter),
        tile("Drift", theme.magenta, drift),
        tile("Hand-drawn line", theme.orange, sketch),
        tile("Neon flicker", theme.magenta, neon),
        tile("Spinner", theme.blue, spinner),
      ]),
    ),
  ],
);
