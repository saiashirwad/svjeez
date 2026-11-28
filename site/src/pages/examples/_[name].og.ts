import { required } from "../../required.ts";
import type { OgCard } from "@svjeez/astro/og";
import { ogScene } from "@svjeez/og";
import { picture, group, shape, rect, shadow, align } from "svjeez";
import { theme } from "@examples/theme";

import { backdrop, copy, mascot } from "../../og/kit";
import { renderStill } from "@svjeez/og/render";
import { example } from "../../examples";
import { windowed } from "../../window";

/** The panel the example sits on: the card's right half, edge to edge. */
const PANEL = { x: 600, w: 600 } as const;

/** The window's widest and tallest: a wide scene takes the full width, a tall or square one the full height. */
const [MAX_W, MAX_H, BAR] = [470, 420, 40];
const HERO = [PANEL.x + PANEL.w / 2, 335] as const;
const accents = [theme.blue, theme.magenta, theme.green, theme.orange, theme.cyan, theme.red];

const hash = (name: string) =>
  Array.from(name).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);

/** A random number generator seeded by `seed` (mulberry32): the same seed always gives the same numbers. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d_2b_79_f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};

/**
 * Where on the window's top edge Blip sits, and how, picked at random from the example's name, so every card has its
 * own and a card is the same on every build. Blip keeps clear of the traffic lights and the file name in the bar.
 */
const perch = (name: string, left: number, width: number) => {
  const random = seeded(hash(name));
  const between = (a: number, b: number) => a + random() * (b - a);
  const middle = left + width / 2;
  const label = (name.length + 4) * 4 + 50;

  const spots = [
    [left + 120, middle - label],
    [middle + label, left + width - 40],
  ].filter(([a, b]) => required(b) > required(a));

  const [a, b] = required(spots[Math.floor(random() * spots.length)]);
  const x = between(required(a), required(b));
  const toward = x < middle ? 1 : -1;
  const flip = random() < 0.5;

  return {
    x,
    size: between(96, 124),
    pose: {
      tilt: between(-6, 14) * toward,
      stretch: [between(1, 1.12), between(0.9, 1)] as const,
      look: [between(3, 6) * toward * (flip ? -1 : 1), between(3, 6)] as const,
      lit: random() < 0.3,
      flip,
      feet: {
        left: [between(-6, 0), between(4, 8)],
        right: [between(0, 8), between(4, 10)],
        kick: between(-10, 20),
      },
    } as const,
  };
};

export default (async ({ params }) => {
  const { name, scene, moment } = example(required(params.name));
  const { title, width, height } = scene;
  const accent = required(accents[hash(name) % accents.length]);
  const WIDTH = Math.min(MAX_W, Math.round(((MAX_H - BAR) * width) / height));
  const h = Math.round((WIDTH * height) / width) + BAR;
  const blip = perch(name, HERO[0] - WIDTH / 2, WIDTH);

  const art = picture.from(
    await renderStill(windowed(scene, { size: [WIDTH, h], title: `${name}.ts` }), {
      time: moment,
    }),
  );

  return ogScene({ theme, title, desc: `The ${name} example, in a window.` }, () =>
    group([
      backdrop(),
      shape({ geometry: rect(PANEL.w, 630), at: [PANEL.x, 0], fill: accent, opacity: 0.14 }),
      shape({
        geometry: rect(WIDTH, h, { radius: 12 }),
        at: HERO,
        anchor: "center",
        fill: theme.background,
        effects: [shadow({ color: "#000000", offset: [0, 18], blur: 40, opacity: 0.16 })],
      }),
      picture({ src: art, width: WIDTH, at: HERO, anchor: "center" }),
      mascot({ at: [blip.x, HERO[1] - h / 2 + 4], size: blip.size, pose: blip.pose }),
      align(
        { place: "left", inset: 80 },
        copy({ title: name, titleSize: 80, width: 500, note: "svjeez example" }),
      ),
    ]),
  );
}) satisfies OgCard;
