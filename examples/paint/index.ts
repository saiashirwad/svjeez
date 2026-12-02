import {
  blur,
  circle,
  ease,
  group,
  linear,
  moved,
  radial,
  rect,
  scene,
  shadow,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { mono, theme } from "../theme";

const TILE = 136;
const GAP = 16;
const CARD: Vec = [112, 112];

const corner = (i: number): Vec => [GAP + i * (TILE + GAP) + (TILE - CARD[0]) / 2, 40];

const label = (i: number, content: string): SceneElement =>
  text(
    {
      size: 12,
      at: [GAP + i * (TILE + GAP) + TILE / 2, 196],
      anchor: "baseline",
      fill: theme.muted,
    },
    content,
  );

const card = rect(CARD[0], CARD[1], { radius: 14 });

const sky = track(linear({ angle: 0, stops: [theme.blue, theme.magenta] }))
  .to(linear({ angle: 90, stops: [theme.blue, theme.orange] }), span(0.4, 1.6), {
    curve: ease.inOut,
  })
  .to(linear({ angle: 0, stops: [theme.blue, theme.magenta] }), span(3.4, 1.6), {
    curve: ease.inOut,
  });

const stripeColors = [
  theme.cyan,
  theme.green,
  theme.yellow,
  theme.orange,
  theme.red,
  theme.magenta,
  theme.blue,
];

const stripes = stripeColors.map((color, k) =>
  shape({ geometry: rect(16, CARD[1]), at: [k * 16, 0], fill: color }),
);

const FEATHER = 48;

export default scene(
  {
    fonts: { sans: mono },
    size: [776, 220],
    duration: 6,
    title: "Paint and effects",
    desc: "A card whose gradient turns and warms, stripes seen through a moving round window while they turn, a soft masked wipe that reveals a card, a card that comes into focus, and a shadow that grows as a card lifts.",
    theme,
    still: 2.2,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),

      shape({ geometry: card, at: corner(0), anchor: "top-left", fill: sky }),
      label(0, "gradient shifts"),

      group(
        {
          at: corner(1),
          rotate: track(0)
            .to(30, span(0.4, 2), { curve: ease.inOut })
            .to(0, span(3.4, 1.6), { curve: ease.inOut }),
          scale: track(1)
            .to(0.85, span(0.4, 2), { curve: ease.inOut })
            .to(1, span(3.4, 1.6), { curve: ease.inOut }),
          clip: track(moved(circle(28), [30, 34]))
            .to(moved(circle(28), [82, 78]), span(0.4, 2), { curve: ease.inOut })
            .to(moved(circle(28), [30, 34]), span(3.4, 1.6), { curve: ease.inOut }),
        },
        stripes,
      ),
      label(1, "moving clip"),

      group(
        {
          at: corner(2),
          mask: (own) =>
            shape({
              geometry: rect(own.width + FEATHER, own.height),
              at: track<Vec>([-own.width - FEATHER, 0]).to([0, 0], span(0.4, 1.8), {
                curve: ease.inOut,
              }),
              fill: linear({
                from: [own.width, 0],
                to: [own.width + FEATHER, 0],
                stops: [
                  [0, "#000000"],
                  [1, "#00000000"],
                ],
              }),
            }),
        },
        [
          shape({
            geometry: card,
            fill: radial({ center: "top-left", stops: [theme.yellow, theme.red] }),
          }),
          shape({ geometry: circle(18), at: [56, 56], fill: theme.background }),
        ],
      ),
      label(2, "masked reveal"),

      shape({
        geometry: card,
        at: corner(3),
        anchor: "top-left",
        fill: theme.green,
        opacity: track(0).to(1, span(0.4, 1.2)).set(0, span(2)),
        effects: [blur(track(12).to(1.5, span(0.4, 1.4), { curve: ease.out }))],
      }),
      shape({
        geometry: card,
        at: corner(3),
        anchor: "top-left",
        fill: theme.green,
        opacity: track(0).to(1, span(1.7, 0.3)).to(0, span(5.4, 0.6)),
      }),
      label(3, "blur-in"),

      shape({
        geometry: card,
        at: corner(4),
        anchor: "top-left",
        fill: theme.surface,
        stroke: { paint: theme.border, width: 1 },
        scale: track(1)
          .to(1.06, span(1, 0.8), { curve: ease.out })
          .to(1, span(3.4, 0.8), { curve: ease.inOut }),
        effects: [
          shadow({
            color: "#000000",
            opacity: 0.45,
            offset: track<Vec>([0, 2])
              .to([0, 12], span(1, 0.8), { curve: ease.out })
              .to([0, 2], span(3.4, 0.8)),
            blur: track(2).to(10, span(1, 0.8), { curve: ease.out }).to(2, span(3.4, 0.8)),
          }),
        ],
      }),
      label(4, "shadow grows"),
    ]),
);
