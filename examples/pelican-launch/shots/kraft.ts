import { required } from "../../required.ts";
import {
  alpha,
  circle,
  ease,
  group,
  moved,
  noise,
  path,
  random,
  rect,
  shape,
  span,
  track,
} from "svjeez";
import type { Color, Paint, SceneElement, Vec } from "svjeez";
import { H, W, caption, chapter, horizon } from "../kit";
import { pelican } from "../rig";
import type { Look } from "../rig";

export const KRAFT = 7;

const ink = "#3A2517";
const cream = "#FBF5E6";

/** A flat, screen-printed pelican: solid inks with a little grain, a brown keyline, red-orange bike. */
const grainy = (light: Color, dark: Color, seed: number): Paint =>
  noise({
    frequency: [0.45, 0.9],
    octaves: 2,
    seed,
    rotate: 20,
    stops: [
      [0.3, dark],
      [0.55, light],
      [0.75, light],
    ],
  });

const print: Look = {
  line: ink,
  width: 0.9,
  body: grainy(cream, "#E2D6BA", 11),
  wing: grainy("#F8F1DF", "#E6DABF", 12),
  primaries: "#1D1916",
  beak: "#F08A24",
  pouch: "#D8481F",
  skin: "#F3A24E",
  leg: "#E8741E",
  frame: "#D9482B",
  metal: "#6B4A33",
  tyre: "#2A211B",
  detail: false,
  far: 0.85,
};

/** The plate that printed slightly off register: an off-white body shape, shifted. */
const underprint: Look = {
  line: "#E9D9AE",
  width: 1.4,
  body: "#EADBB4",
  wing: "#EADBB4",
  primaries: "#EADBB4",
  beak: "none",
  frame: "none",
  tyre: "none",
  detail: false,
};

const ground = horizon(486, 2400);
const [cx, cy] = ground.center;
const R = ground.radius;
const SOIL = 104;

const polar = (deg: number, r: number): Vec => {
  const a = (deg * Math.PI) / 180;

  return [Math.round(r * Math.sin(a) * 10) / 10, Math.round(-r * Math.cos(a) * 10) / 10];
};

const grass = random("kraft-grass");
const rnd = () => grass();

/** One tuft: a fan of blades that lean off the rim. */
const tuft = ({ deg, size, tone }: { deg: number; size: number; tone: Color }): SceneElement => {
  const blades = 5;
  let p = path();

  for (let i = 0; i < blades; i += 1) {
    const lean = (i - (blades - 1) / 2) * 0.5 + (rnd() - 0.5) * 0.3;
    const h = size * (0.7 + rnd() * 0.5) * (1 - Math.abs(i - 2) * 0.12);
    p = p
      .moveTo([i * 2.2 - 4.4 - 1.4, 2])
      .quadTo([i * 2.2 - 4.4 + lean * 5, -h * 0.55], [i * 2.2 - 4.4 + lean * h * 0.5, -h]);
    p = p.quadTo([i * 2.2 - 4.4 + lean * 3 + 1.2, -h * 0.5], [i * 2.2 - 4.4 + 1.4, 2]);
  }

  return group({ offset: [...polar(deg, R + 2)], rotate: deg }, [
    shape({ geometry: p, fill: tone }),
  ]);
};

/** Where each tuft stands along the rim, drawn once; the blades are drawn when `tuft` builds them. */
const tuftSpecs = (() => {
  const out: Array<{ deg: number; size: number; tone: Color }> = [];
  const tones: Array<Color> = ["#3F6B2F", "#4F7C38", "#2F5527", "#648F43"];

  for (let deg = -26, i = 0; deg <= 26; deg += 0.55 + rnd() * 0.7, i += 1) {
    out.push({ deg, size: 9 + rnd() * 16, tone: tones[i % tones.length] ?? required(tones[0]) });
  }

  return out;
})();

const tufts = tuftSpecs.map(tuft);

/** Flecks of darker pigment stippled along the edge of the grass and the soil line. */
const stipple = ({ r, tone, width }: { r: number; tone: Color; width: number }): SceneElement =>
  shape({ geometry: circle(r), stroke: { paint: tone, width, dash: [1.2, 5.5], cap: "round" } });

/** The hill: flat grass and soil circles that turn slowly about their center, so tufts slide under the riders. */
const hill = (): SceneElement =>
  group({ offset: [cx, cy] }, [
    group({ rotate: track(0).to(-4.2, span(0, KRAFT), { curve: ease.linear }), origin: "own" }, [
      shape({ geometry: circle(R), fill: "#7DA14E" }),
      stipple({ r: R - 3, tone: "#3C6A2C", width: 7 }),
      stipple({ r: R - 10, tone: "#4A7A34", width: 5 }),
      stipple({ r: R - 22, tone: "#4C7C36", width: 4 }),
      shape({ geometry: circle(R - SOIL), fill: "#9A6A42" }),
      stipple({ r: R - SOIL + 4, tone: "#5A3A20", width: 8 }),
      stipple({ r: R - SOIL - 8, tone: "#6E4527", width: 6 }),
      stipple({ r: R - SOIL + 14, tone: "#3C6A2C", width: 4 }),
      tufts,
    ]),
  ]);

/** Printed grain over the hill: mottled pigment in the grass, gritty soil. Static, clipped to the hill. */
const hillGrain = (): SceneElement =>
  group({ clip: moved(circle(R), [cx, cy]), blend: "multiply" }, [
    shape({
      geometry: rect(W + 160, H - 470),
      offset: [-80, 470],
      fill: [
        {
          paint: noise({
            frequency: [0.06, 0.2],
            octaves: 4,
            seed: 31,
            stops: [
              [0.3, "#7F9A62"],
              [0.6, "#E8EED8"],
              [0.8, "#FFFFFF"],
            ],
          }),
        },
      ],
      opacity: 0.5,
    }),
    shape({
      geometry: rect(W + 160, H - 470),
      offset: [-80, 470],
      fill: noise({
        frequency: 0.9,
        octaves: 1,
        seed: 7,
        stops: [
          [0.45, "#6A5036"],
          [0.62, "#FFFFFF"],
        ],
      }),
      opacity: 0.55,
    }),
  ]);

/** Tan kraft: fibres running one way, a second coarser set across, pulp mottling and dark flecks. */
const kraftPaper = (): SceneElement =>
  group([
    shape({
      geometry: rect(W + 200, H + 200),
      offset: [-100, -100],
      fill: [
        "#CDB98F",
        {
          paint: noise({
            frequency: [0.012, 0.35],
            octaves: 3,
            seed: 3,
            rotate: -8,
            stops: [
              [0.3, "#B49E70"],
              [0.55, alpha("#CDB98F", 0)],
              [0.75, "#E2D2AC"],
            ],
          }),
          opacity: 0.6,
        },
        {
          paint: noise({
            frequency: [0.02, 0.6],
            octaves: 2,
            seed: 9,
            rotate: 62,
            stops: [
              [0.35, "#A98F5E"],
              [0.6, alpha("#CDB98F", 0)],
            ],
          }),
          opacity: 0.2,
        },
        {
          paint: noise({
            frequency: 0.004,
            octaves: 3,
            seed: 17,
            stops: [
              [0.3, "#BBA676"],
              [0.7, alpha("#D8C69C", 0)],
            ],
          }),
          opacity: 0.5,
        },
        {
          paint: noise({
            frequency: 0.55,
            octaves: 1,
            seed: 23,
            stops: [
              [0.68, alpha("#5B4326", 0)],
              [0.74, "#5B4326"],
            ],
          }),
          opacity: 0.5,
        },
        {
          paint: noise({
            frequency: [0.3, 0.05],
            octaves: 1,
            seed: 41,
            rotate: 35,
            stops: [
              [0.64, alpha("#F0E4C4", 0)],
              [0.72, "#F0E4C4"],
            ],
          }),
          opacity: 0.22,
        },
      ],
    }),
  ]);

/** Paper tooth over everything, so inks sit in the sheet rather than on it. */
const tooth = (): SceneElement =>
  shape({
    geometry: rect(W + 200, H + 200),
    offset: [-100, -100],
    blend: "multiply",
    opacity: 0.5,
    fill: noise({
      frequency: 0.75,
      octaves: 2,
      seed: 52,
      stops: [
        [0.25, "#BDAE92"],
        [0.55, "#F6F0E2"],
        [0.7, "#FFFFFF"],
      ],
    }),
  });

const riders = [
  { x: 206, scale: 1.42, period: 1.3, lift: 1.4, phase: 0 },
  { x: 576, scale: 1.55, period: 1, lift: 1.9, phase: 0.35 },
  { x: 946, scale: 1.34, period: 1.7, lift: 1.1, phase: 0.8 },
] as const;

/** Each rider bobs on their own period, so the identical pedalling does not read as a clone. */
const bob = (period: number, lift: number, phase: number) =>
  track
    .keyframes([
      [0, [0, 0]],
      [period * 0.5, [0, -lift], ease.inOut],
      [period, [0, 0], ease.inOut],
    ])
    .loop(period, { phase });

const rider = ({ x, scale, period, lift, phase }: (typeof riders)[number]): SceneElement => {
  const { point, angle } = ground.at(x);

  return group({ offset: [point[0], point[1] + 2], rotate: angle, origin: "own" }, [
    group({ scale, origin: "own", motion: { offset: bob(period, lift, phase) } }, [
      group({ offset: [2.2, 1.6], opacity: 0.9 }, [pelican({ look: underprint, phase: x / 97 })]),
      pelican({ look: print, phase: x / 97 }),
    ]),
  ]);
};

export const kraft = (): SceneElement =>
  group([
    group(
      {
        motion: { offset: track<Vec>([6, 0]).to([-14, 5], span(0, KRAFT), { curve: ease.linear }) },
      },
      [
        kraftPaper(),
        hill(),
        hillGrain(),
        // The shared horizon: the grass line, drifting with the hill it edges; `share` tweens it in scene space.
        shape({
          key: "horizon",
          geometry: ground.visible(ground.reach),
          offset: ground.center,
          stroke: { paint: "#3C6A2C", width: 4 },
        }),
        riders.map(rider),
      ],
    ),
    tooth(),
    chapter({ numeral: "V", medium: "Screen print", fill: ink, length: KRAFT }),
    caption({ when: [1.4, 4.2], fill: ink }, "Some days, friends come along."),
  ]);
