import {
  alpha,
  arc,
  blur,
  circle,
  count,
  ease,
  enter,
  exit,
  group,
  line,
  linear,
  numeral,
  polar,
  radial,
  rect,
  rotated,
  run,
  shape,
  span,
  text,
  track,
  typed,
} from "svjeez";
import type { Hex, Vec } from "svjeez";
import { pattern } from "svjeez/fx";
import { H, W, WHITE, t } from "./kit";

const INK = "#8FA3C7";
const DIM = "#4C5A78";

const LEFT = 48;
/** Where 29 characters of 7.2 each end 48 from the right edge. */
const RIGHT = 703.2;

const KEYSTROKE = 0.022;

/** A line of the readout that types itself, its first character `after` seconds into the stage. */
const readout = (at: Vec, words: string, after: number, fill: Hex = DIM) =>
  text(
    { font: "mono", size: 12, fill, at },
    typed(words, t.hud.at(after - KEYSTROKE, words.length * KEYSTROKE)),
  );

const topLeft = line([32, 58], [32, 32], [58, 32]);
const topRight = line([W - 58, 32], [W - 32, 32], [W - 32, 58]);

const frame = [0, 180]
  .flatMap((turn) => [topLeft, topRight].map((corner) => rotated(corner, turn, [W / 2, H / 2])))
  .map((geometry, i) =>
    shape({
      geometry,
      stroke: { paint: INK, width: 1.2 },
      draw: track(0).to(1, t.hud.at(i * 0.06, 0.4)),
    }),
  );

const scan = shape({
  geometry: rect(W, 1.5),
  fill: linear({ stops: [alpha(INK, 0), alpha(INK, 0.8), alpha(INK, 0)] }),
  at: track<Vec>([0, 0]).to([0, H], span(t.hud.start - 0.1, 0.8), { curve: ease.inOut }),
  opacity: track(0)
    .to(1, span(t.hud.start - 0.1, 0.1))
    .to(0, t.hud.at(0.55, 0.15)),
});

export const hud = group(
  { motion: [enter(t.hud.at(0, 0.3)), exit(t.collapse.at(0, 0.3), { curve: ease.in })] },
  [
    scan,
    frame,
    readout([LEFT, 60], "Sgr A*", 0.2, INK),
    readout([LEFT, 77], "230 GHz", 0.5),
    readout([RIGHT, 60], "Mass 4.3 million solar masses", 0.3),
    text({ font: "mono", size: 12, fill: WHITE, at: [RIGHT, 77] }, [
      "T+ ",
      count(track(0).to(t.end, span(0, t.end), { curve: ease.linear }), {
        format: numeral({ decimals: 2, pad: 2 }),
        rate: 100,
      }),
      run({ fill: DIM }, "s"),
    ]),
    readout([LEFT, H - 48], "Schwarzschild radius 12.7 million km", 0.7),
  ],
);

export const reticle = group(
  { motion: [enter(t.hud.at(0.3, 0.4)), exit(t.title.at(-0.2, 0.4), { curve: ease.in })] },
  [
    shape({
      geometry: circle(150),
      stroke: { paint: INK, width: 1, dash: [1, 5] },
      opacity: 0.5,
      rotate: track(0).to(90, span(0, t.end), { curve: ease.linear }),
    }),
    shape({
      geometry: circle(190),
      stroke: { paint: INK, width: 0.6, dash: [40, 8, 2, 8] },
      opacity: 0.3,
      rotate: track(0).to(-60, span(0, t.end), { curve: ease.linear }),
    }),
    [0, 90, 180, 270].map((angle, i) =>
      shape({
        geometry: line(polar(160, angle), polar(172, angle)),
        stroke: { paint: INK, width: 1.2 },
        draw: track(0).to(1, t.hud.at(0.4 + i * 0.08, 0.3)),
      }),
    ),
    [-40, 140].map((start) =>
      shape({
        geometry: arc({ radius: 178, start, sweep: 80 }),
        stroke: { paint: INK, width: 1.4 },
        draw: track(0).to(1, t.hud.at(0.6, 0.6), { curve: ease.inOut }),
      }),
    ),
  ],
);

const WORDS = "EVENT HORIZON";

/** The title comes into focus from its middle letter out, and blurs away the same way. */
export const title = Array.from(WORDS, (letter, i) => {
  const place = i - (WORDS.length - 1) / 2;
  const focus = t.title.at(Math.abs(place) * 0.07, 1.1);
  const lose = t.title.at(-0.3 + Math.abs(place) * 0.035, 0.6);

  return (
    letter !== " " &&
    text(
      {
        size: 30,
        fill: WHITE,
        at: [W / 2 + place * 30, H - 72],
        anchor: "baseline",
        effects: [blur(track(12).to(0, focus).to(14, lose, { curve: ease.in }))],
        motion: [
          enter(focus, { from: { offset: [0, 10] } }),
          exit(lose, { to: { offset: [0, -6] }, curve: ease.in }),
        ],
      },
      letter,
    )
  );
});

export const flash = shape({
  geometry: rect(W, H),
  fill: WHITE,
  opacity: track(0).to(0.3, t.ignite.at(0, 0.04)).to(0, t.ignite.at(0.04, 0.6)),
});

/** What the camera itself adds: scan lines and dark corners. */
export const lens = [
  shape({
    geometry: rect(W, H),
    fill: pattern({
      size: [4, 3],
      tile: shape({ geometry: rect(4, 1), fill: "#000000", opacity: 0.18 }),
    }),
  }),
  shape({
    geometry: rect(W, H),
    fill: radial({
      center: [W / 2, H / 2],
      radius: [W * 0.75, H * 0.75],
      stops: [
        [0.55, "#00000000"],
        [1, "#000000B3"],
      ],
    }),
  }),
];
