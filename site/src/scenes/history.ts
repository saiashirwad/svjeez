import { createRequire } from "node:module";
import { globe, globeShape } from "@svjeez/geo";
import type { Topology } from "@svjeez/geo";
import { mermaid } from "@svjeez/mermaid";
import {
  around,
  circle,
  ease,
  ellipse,
  enter,
  exit,
  group,
  line,
  linear,
  moved,
  path,
  rect,
  scene,
  sequence,
  shape,
  span,
  text,
  tokens,
  track,
  typed,
} from "svjeez";
import type { Vec } from "svjeez";
import { round } from "../../../examples/meadow.ts";
import { theme } from "../../../examples/colors.ts";
import { blip, jumps } from "./blip";
import { field, paint } from "./meadow";

const ink = "#142E40",
  paper = "#FFF9E9",
  gold = "#FFCA36",
  red = "#FF664B",
  jade = "#08755F";
const night = "#19223F";
const smooth = { curve: ease.inOut };
const even = { curve: ease.linear };
const title = { weight: 900, size: 58, anchor: "center", fill: ink } as const;
const note = { ...title, size: 34, weight: 700 };
const page = rect(1200, 675);
const spark = path.parse("M0 -22Q2 -2 17 0Q2 2 0 22Q-2 2 -17 0Q-2 -2 0 -22Z");
const stars = Array.from({ length: 35 }, (_, i) =>
  shape({
    geometry: i % 4 === 0 ? spark : circle(4),
    at: [32 + ((i * 297) % 1120), 94 + ((i * i * 43) % 485)],
    scale: 0.35 + (i % 3) * 0.16,
    fill: i % 3 ? paper : gold,
  }),
);
const rays = around(12, moved(rect(8, 34, { radius: 4 }), [-4, -206]));
const pop = { curve: ease.pop };

// The last typing dot leaves the Strata window and takes the first O on the board.
let dot = track<Vec>([897, 418])
  .to([897, 395], span(2.6, 0.22))
  .to([897, 418], span(2.82, 0.23))
  .to([220, 311], span(3.65, 1.25), smooth);
for (let i = 0; i < 8; i++) {
  const x = 220 + i * 103,
    t = 4.9 + i * 0.23;
  dot = dot
    .to([x + 45, 259], span(t, 0.11), { curve: ease.out })
    .to([x + 103, 311], span(t + 0.11, 0.12), { curve: ease.in });
}
const opening = group([
  shape({ geometry: page, fill: "#1E1919" }),
  text(
    { ...title, at: [600, 137], fill: paper, motion: exit(span(3.65, 0.3)) },
    "It started with one SVG.",
  ),
  group({ motion: exit(span(3.65, 0.3), { to: { offset: [0, 50] } }) }, [
    shape({
      geometry: rect(824, 286, { radius: 26 }),
      at: [188, 208],
      fill: "#332B29",
      stroke: { paint: "#AF9072", width: 2 },
    }),
    ([red, gold, "#78CC92"] as const).map((fill, i) =>
      shape({ geometry: circle(8), at: [222 + i * 26, 237], fill }),
    ),
    text({ ...note, at: [600, 238], size: 23, fill: "#F0D0A4" }, "strata-agents.svg"),
    shape({ geometry: line([190, 266], [1010, 266]), stroke: { paint: "#AF9072", width: 2 } }),
    text(
      { ...note, at: [243, 321], anchor: "left", fill: paper },
      typed(track("").to("@Scout, any thoughts?", span(0.5, 1.35))),
    ),
    group({ motion: enter(span(1.9, 0.28), { from: { offset: [0, 15] } }) }, [
      shape({ geometry: rect(575, 86, { radius: 42 }), at: [368, 375], fill: "#51443B" }),
      text(
        { ...note, at: [404, 418], anchor: "left", size: 30, fill: paper },
        "Reading the branch above",
      ),
      [0, 1].map((i) =>
        shape({
          geometry: circle(10),
          at: [833 + i * 32, 418],
          fill: gold,
          motion: {
            offset: track<Vec>([0, 0])
              .to([0, -14], span(2.3 + i * 0.15, 0.22))
              .to([0, 0], span(2.52 + i * 0.15, 0.23)),
          },
        }),
      ),
    ]),
    text(
      { ...note, at: [600, 564], fill: "#F4D6A9", size: 30 },
      "A 26-second demo, drawn by hand.",
    ),
  ]),
  group({ motion: [enter(span(4, 0.38)), exit(span(9.5, 0.32))] }, [
    text(
      { ...title, size: 52, at: [600, 133], fill: paper },
      "One tiny edit. Eight sets of keyframes.",
    ),
    text({ ...note, at: [600, 205], fill: gold }, "Give Scout another 0.7 seconds."),
    Array.from({ length: 8 }, (_, i) => {
      const x = 220 + i * 103;
      return group(
        { at: track<Vec>([x, 370]).to([x + 48 - i * 4, 370], span(4.9 + i * 0.23, 0.42), smooth) },
        [
          shape({
            geometry: rect(70, 89, { radius: 14 }),
            at: [-35, -44],
            fill: i % 2 ? "#63554A" : "#504643",
          }),
          shape({
            geometry: line([-13, 0], [0, -14], [13, 0], [0, 14], [-13, 0]),
            stroke: { paint: gold, width: 5, join: "round" },
          }),
        ],
      );
    }),
    text(
      { ...note, at: [600, 473], fill: gold, motion: enter(span(6.65, 0.3)) },
      "31.3% to 34%    /    8.14 s to 8.84 s",
    ),
    text(
      { ...note, at: [600, 553], fill: paper, size: 38, motion: enter(span(6.95, 0.45)) },
      "With svg-motion, we could time it in seconds.",
    ),
  ]),
  shape({
    geometry: circle(10),
    at: dot.to([600, 188], span(9.55, 1.45), smooth),
    opacity: track(0).to(1, span(2, 0.2)),
    origin: "at",
    scale: track(1).to(4.6, span(9.8, 1.15), smooth),
    fill: gold,
  }),
]);

const grid = group([
  shape({ geometry: page, fill: night }),
  text(
    { ...note, at: [600, 589], fill: paper, motion: exit(span(4.74, 0.32)) },
    "The first library drew a game, move by move.",
  ),
  [-68, 68].flatMap((n) => [
    shape({
      geometry: line([600 + n, 126], [600 + n, 522]),
      stroke: { paint: "#7484A7", width: 7, cap: "round" },
      draw: track(0).to(1, span(0.04, 0.44)),
    }),
    shape({
      geometry: line([402, 324 + n], [798, 324 + n]),
      stroke: { paint: "#7484A7", width: 7, cap: "round" },
      draw: track(0).to(1, span(0.17, 0.45)),
    }),
  ]),
  // The opening game's actual move order, from 9af708bc.
  [4, 1, 0, 8, 6, 2, 3].map((cell, i) => {
    const x = 464 + (cell % 3) * 136,
      y = 188 + Math.floor(cell / 3) * 136;
    const start = 0.61 + i * 0.47;
    return i % 2 === 0
      ? group(
          { at: [x, y] },
          [-1, 1].map((d, j) =>
            shape({
              geometry: line([-36, -36 * d], [36, 36 * d]),
              stroke: { paint: red, width: 15, cap: "round" },
              draw: track(0).to(1, span(start + j * 0.14, 0.18)),
            }),
          ),
        )
      : shape({
          geometry: circle(39),
          at: [x, y],
          stroke: { paint: gold, width: 14 },
          draw: i === 1 ? 1 : track(0).to(1, span(start, 0.35)),
        });
  }),
  shape({
    geometry: circle(40),
    at: [600, 188],
    fill: gold,
    origin: "at",
    scale: track(1).to(0, span(0.85, 0.35)),
  }),
  shape({
    geometry: line([464, 123], [464, 525]),
    stroke: { paint: paper, width: 10, cap: "round" },
    draw: track(0).to(1, span(3.98, 0.42)),
  }),
  shape({
    geometry: circle(46),
    at: [736, 460],
    fill: gold,
    origin: "at",
    scale: track(0).to(22, span(4.92, 1.07), smooth),
  }),
]);

const name = group([
  shape({ geometry: page, fill: gold }),
  text({ ...note, at: [600, 195], motion: exit(span(2.9, 0.35)) }, "svg-motion got a new name."),
  (
    [
      ["s", 350],
      ["v", 442],
      ["j", 533],
      ["e", 603],
      ["e", 693],
      ["z", 782],
    ] as const
  ).map(([letter, x], i) =>
    text(
      {
        ...title,
        size: 170,
        at: [x, 338],
        motion: [
          enter(span(0.18 + i * 0.14, 0.55), { from: { offset: [0, -100] }, curve: ease.pop }),
          exit(span(3.04, 0.21)),
        ],
      },
      letter,
    ),
  ),
  shape({
    geometry: path.parse("M328 444Q554 405 865 436"),
    stroke: { paint: red, width: 17, cap: "round" },
    draw: track(0).to(1, span(1.42, 0.63)),
  }),
  shape({
    geometry: circle(8),
    at: [600, 338],
    fill: night,
    origin: "at",
    scale: track(0).to(90, span(3.22, 0.77), smooth),
  }),
]);

// oxlint-disable-next-line typescript/no-unsafe-assignment -- world-atlas supplies TopoJSON without declarations.
const atlas: Topology = createRequire(import.meta.url)("world-atlas/land-110m.json");
const planet = globe(atlas, {
  radius: 177,
  facing: [-54, 15],
  lean: -15,
  turn: { by: 200, when: span(0, 5.8) },
  simplify: 2.2,
});
const space = group([
  shape({ geometry: page, fill: night }),
  stars,
  group(
    {
      at: [600, 308],
      origin: "at",
      scale: track(0).to(1, span(0.02, 0.75), pop).to(0.08, span(5, 1), smooth),
    },
    [
      shape({ geometry: circle(190), fill: "#365988" }),
      shape({ geometry: planet.sphere, fill: "#54B8FA" }),
      globeShape({ of: planet.land, fill: "#92E297" }),
      shape({
        geometry: path.parse("M0 -177A177 177 0 0 1 0 177Q230 56 0 -177Z"),
        fill: "#131D52",
        opacity: 0.3,
      }),
    ],
  ),
  group(
    {
      at: [600, 308],
      origin: "at",
      rotate: track(-90).to(270, span(0.2, 4.7), even),
      motion: exit(span(4.8, 0.28)),
    },
    [
      shape({
        geometry: circle(231),
        stroke: { paint: paper, width: 2, dash: [4, 13] },
        opacity: 0.58,
      }),
      shape({
        geometry: path.parse("M-32 -251L37 -231L-32 -210L-16 -231Z"),
        fill: paper,
        stroke: { paint: ink, width: 4, join: "round" },
      }),
      shape({ geometry: line([-16, -231], [31, -231]), stroke: { paint: red, width: 4 } }),
    ],
  ),
  text(
    { ...title, size: 45, fill: paper, at: [600, 602], motion: exit(span(4.8, 0.35)) },
    "Maps could spin.",
  ),
]);

const bars = group([
  shape({ geometry: page, fill: "#FFE5CF" }),
  text({ ...title, at: [600, 581] }, "Charts could bounce."),
  [160, 240, 310, 218, 350].map((height, i) =>
    group(
      {
        at: [300 + i * 150, 482],
        origin: "at",
        scale: track<Vec>([1, 0]).to([1, 1], span(0.25 + i * 0.7, 0.55), pop),
      },
      [
        shape({
          geometry: rect(106, height, { radius: 24 }),
          at: [-53, -height],
          fill: i % 2 ? red : jade,
        }),
        [-14, 14].map((x) => shape({ geometry: circle(5), at: [x, -height + 30], fill: paper })),
        shape({
          geometry: path.parse("M-7 0Q0 9 7 0"),
          at: [0, -height + 40],
          stroke: { paint: paper, width: 4, cap: "round" },
        }),
      ],
    ),
  ),
  shape({
    geometry: circle(21),
    fill: gold,
    stroke: { paint: "#B06218", width: 3 },
    at: track<Vec>([600, 308])
      .to([300, 301], span(0, 0.7), smooth)
      .to([375, 140], span(0.7, 0.35), { curve: ease.out })
      .to([450, 221], span(1.05, 0.35), { curve: ease.in })
      .to([525, 89], span(1.4, 0.35), { curve: ease.out })
      .to([600, 151], span(1.75, 0.35), { curve: ease.in })
      .to([675, 100], span(2.1, 0.35), { curve: ease.out })
      .to([750, 243], span(2.45, 0.35), { curve: ease.in })
      .to([825, 62], span(2.8, 0.35), { curve: ease.out })
      .to([900, 111], span(3.15, 0.35), { curve: ease.in })
      .to([600, 179], span(3.65, 1.2), smooth),
  }),
]);

const hello = jumps([
  { land: 2.1, height: 36 },
  { land: 4.05, height: 66 },
]);
const arrival = group([
  shape({ geometry: page, fill: "#FFE5CF" }),
  shape({
    geometry: ellipse(178, 20),
    at: [600, 464],
    fill: "#EDB992",
    motion: enter(span(0.3, 0.35)),
  }),
  group({ at: [600, 308], origin: "at", scale: track(0).to(1, span(0.08, 0.68), pop) }, [
    shape({
      geometry: rays,
      stroke: { paint: "#FF902A", width: 5 },
      fill: "#FF902A",
      motion: [enter(span(0.85, 0.2)), exit(span(1.46, 0.4))],
    }),
    group(
      { at: [-234, -214.5], origin: "at", scale: 2.25 },
      blip({
        feet: {},
        blinks: [1.6, 3.5, 5.3],
        body: { offset: hello.body },
        bulb: hello.bulb,
        stretch: hello.stretch,
      }),
    ),
  ]),
  shape({ geometry: circle(21), at: [600, 179], fill: gold, motion: exit(span(0.55, 0.22)) }),
  text({ ...title, at: [600, 558], motion: exit(span(2.55, 0.3)) }, "The dot found a home."),
  text(
    { ...title, at: [600, 558], motion: enter(span(2.9, 0.4), { from: { offset: [0, 24] } }) },
    "We named the little guy Blip.",
  ),
  [0, 1, 2, 3].map((i) =>
    shape({
      geometry: spark,
      at: [i < 2 ? 353 : 847, 212 + (i % 2) * 119],
      fill: red,
      origin: "at",
      scale: track(0)
        .to(1, span(3.6 + i * 0.1, 0.3), pop)
        .to(0, span(4.8 + i * 0.1, 0.4)),
    }),
  ),
]);

// A second pass pulls the last pose back into register with the first.
const leap = jumps([
  { land: 1.7, height: 90 },
  { land: 4.55, height: 90 },
]);
const loop = group([
  shape({ geometry: page, fill: "#CBEDFC" }),
  text({ ...title, at: [600, 133], size: 49 }, "Could Blip land where he started?"),
  shape({ geometry: ellipse(303, 25), at: [600, 455], fill: "#9BD3DF" }),
  group({ at: [330, 171], origin: "at", scale: 1.7, opacity: 0.22 }, blip({ feet: {} })),
  group(
    {
      at: track<Vec>([330, 171])
        .to([520, 171], span(1.3, 0.4), even)
        .to([330, 171], span(4.15, 0.4), even),
      origin: "at",
      scale: 1.7,
    },
    blip({
      feet: {},
      body: { offset: leap.body },
      bulb: leap.bulb,
      stretch: leap.stretch,
      blinks: [2.1, 4.98],
    }),
  ),
  group({ motion: [enter(span(2, 0.3)), exit(span(3.68, 0.25))] }, [
    shape({
      geometry: path.parse("M507 494V508H697V494M507 522V508M697 522V508"),
      stroke: { paint: "#B23826", width: 5, cap: "round" },
    }),
    text(
      { ...note, at: [600, 569], fill: "#922C21", weight: 900 },
      "Loop check caught a 190 px jump.",
    ),
  ]),
  text(
    { ...title, at: [600, 559], fill: jade, size: 48, motion: enter(span(4.75, 0.3)) },
    "Now it loops!",
  ),
  shape({
    geometry: line([728, 317], [752, 340], [807, 268]),
    stroke: { paint: jade, width: 15, join: "round", cap: "round" },
    draw: track(0).to(1, span(4.74, 0.45)),
  }),
]);

const route = mermaid(
  `flowchart LR
 A{Wind?} -->|No| B[Wait]
 B --> A
 A -->|Yes| C[Run]
 C --> D(Fly!)`,
  {
    font: round,
    weight: 900,
    textSize: 24,
    colors: {
      background: paper,
      text: ink,
      line: ink,
      accent: jade,
      highlight: red,
      roles: { decision: "#BB4C23" },
    },
    focus: [
      { when: span(0.6, 2.9), path: ["A", "B", "A"] },
      { when: span(3.85, 3.45), color: jade, path: ["A", "C", "D"] },
    ],
  },
);
// The November texture experiment put moving scenes on the walls of a gallery.
const gallery = group([
  shape({ geometry: page, fill: night }),
  group({ at: [600, 333], origin: "at", scale: track(1).to(1.65, span(0.1, 5.3), smooth) }, [
    shape({ geometry: path.parse("M-600 -333L-227 -136V135L-600 342Z"), fill: "#364775" }),
    shape({ geometry: path.parse("M600 -333L227 -136V135L600 342Z"), fill: "#364775" }),
    shape({ geometry: path.parse("M-600 342L-227 135H227L600 342Z"), fill: "#27375A" }),
    [-2, -1, 0, 1, 2].map((i) =>
      shape({
        geometry: line([i * 110, 135], [i * 277, 342]),
        stroke: { paint: "#55618B", width: 2 },
      }),
    ),
    [164, 210, 286].map((y) =>
      shape({ geometry: line([-600, y], [600, y]), stroke: { paint: "#55618B", width: 2 } }),
    ),
    [-1, 1].map((side) =>
      group({ at: [side * 385, 0], scale: [0.76, 1], origin: "at", rotate: side * -15 }, [
        shape({ geometry: rect(217, 225, { radius: 7 }), anchor: "center", fill: gold }),
        shape({
          geometry: rect(194, 202),
          anchor: "center",
          fill: side === 1 ? "#FFE7AE" : "#9CE2D0",
        }),
        group({ origin: "at", rotate: track(0).to(side * 360, span(0, 6), even) }, [
          shape({
            geometry: around(9, moved(ellipse(13, 30), [0, 48])),
            fill: side === 1 ? red : jade,
          }),
          shape({ geometry: circle(31), fill: gold }),
        ]),
      ]),
    ),
    shape({ geometry: rect(290, 198, { radius: 6 }), at: [-145, -99], fill: gold }),
    shape({ geometry: rect(270, 178), at: [-135, -89], fill: "#C3E9FC" }),
    shape({ geometry: path.parse("M-135 48Q0 0 135 48V89H-135Z"), fill: "#A2D970" }),
    group(
      { at: [-94, -94], scale: 0.9, origin: "at" },
      blip({
        feet: {},
        blinks: [1.4, 4.8],
        body: {
          offset: track<Vec>([0, 0]).to([0, -10], span(0, 0.5)).to([0, 0], span(0.5, 0.5)).loop(6),
        },
      }),
    ),
  ]),
  text(
    { ...title, at: [600, 91], fill: paper, size: 43 },
    "We hung moving pictures in a 3D gallery.",
  ),
  text(
    { ...note, at: [600, 602], fill: paper, motion: enter(span(2.5, 0.45)) },
    "That experiment led to MotionIR.",
  ),
]);

const breeze = group([
  shape({ geometry: page, fill: paper }),
  text({ ...title, size: 47, at: [600, 120] }, "Mermaid diagrams could tell a story."),
  group(
    {
      at: [600, 317],
      anchor: "center",
      scale: Math.min(1020 / route.size[0], 260 / route.size[1]),
    },
    route.node,
  ),
  group({ at: track<Vec>([94, 468]).to([876, 468], span(4.5, 2.75), smooth) }, [
    shape({ geometry: ellipse(75, 10), at: [104, 163], fill: "#E6D3AD" }),
    blip({
      feet: {},
      blinks: [1, 2.6, 4.2],
      body: {
        offset: track<Vec>([0, 0])
          .to([0, -19], span(0, 0.25))
          .to([0, 0], span(0.25, 0.25))
          .loop(16),
      },
    }),
  ]),
  text({ ...note, at: [566, 565], motion: exit(span(3.35, 0.25)) }, "Still waiting for a breeze…"),
  text(
    { ...title, at: [357, 565], size: 48, fill: jade, motion: enter(span(5.85, 0.28)) },
    "There it is!",
  ),
]);

const sky = tokens({
  light: { top: "#BFE8FF", bottom: "#FFFBE3", letter: "#142E40" },
  dark: { top: "#132743", bottom: "#314B68", letter: "#FFF9E9" },
});
const finale = group([
  shape({
    geometry: page,
    fill: linear({ from: [0, 0], to: [0, 675], stops: [sky.top, sky.bottom] }),
  }),
  group({ at: [0, 180], origin: "at", scale: 0.75 }, field()),
  group({ motion: [enter(span(0.4, 0.45)), exit(span(5.55, 0.35))] }, [
    text({ ...title, at: [115, 212], anchor: "left", fill: sky.letter, size: 64 }, "One gust."),
    text(
      {
        ...title,
        at: [115, 291],
        anchor: "left",
        fill: sky.letter,
        size: 56,
        motion: enter(span(1.65, 0.45)),
      },
      "A whole meadow.",
    ),
    text(
      {
        ...note,
        at: [115, 363],
        anchor: "left",
        fill: sky.letter,
        size: 30,
        motion: enter(span(3.3, 0.35)),
      },
      "The kite, scarf and daisies share it.",
    ),
  ]),
  group({ motion: enter(span(6.12, 0.5), { from: { offset: [0, 24] } }) }, [
    text({ ...title, size: 112, at: [116, 230], anchor: "left", fill: sky.letter }, "svjeez"),
    shape({
      geometry: path.parse("M118 301Q340 277 474 298"),
      stroke: { paint: "#FFAB20", width: 12, cap: "round" },
      draw: track(0).to(1, span(6.65, 0.6)),
    }),
    text(
      {
        ...note,
        at: [117, 356],
        fill: sky.letter,
        size: 34,
        anchor: "left",
        motion: enter(span(7.5, 0.42)),
      },
      "Still just one SVG.",
    ),
  ]),
]);

export const chapters = [
  { at: 0, date: "23 OCT 2026", name: "Strata", art: opening, color: paper },
  { at: 11, date: "23 OCT 2026", name: "Tic-tac-toe", art: grid, color: paper },
  { at: 17, date: "27 OCT 2026", name: "A new name", art: name, color: ink },
  { at: 21, date: "29 OCT 2026", name: "Maps", art: space, color: paper },
  { at: 27, date: "29 OCT 2026", name: "Charts", art: bars, color: ink },
  { at: 32, date: "15 NOV 2026", name: "Blip", art: arrival, color: ink },
  { at: 38, date: "18 NOV 2026", name: "Loop checks", art: loop, color: ink },
  { at: 44, date: "30 NOV 2026", name: "The gallery", art: gallery, color: paper },
  { at: 50, date: "12 DEC 2026", name: "Mermaid paths", art: breeze, color: ink },
  { at: 58, date: "12 DEC 2026", name: "The meadow", art: finale, color: sky.letter },
] as const;

const duration = 70;
export default scene(
  {
    title: "The little dot that could",
    desc: "A typing dot escapes from Strata, visits the first games, maps and charts made with svjeez, and finds a home on Blip’s antenna.",
    size: [1200, 675],
    duration,
    still: 67,
    loop: false,
    fonts: { sans: round },
    theme: { ...theme, ...paint, ...sky },
  },
  () =>
    chapters.map(({ at, date, art, color }, i) => {
      const end = chapters[i + 1]?.at ?? duration;
      const visible = at === 0 ? track(1) : track(0).set(1, span(at));
      return group(
        { opacity: end === duration ? visible : visible.set(0, span(end)) },
        sequence({ when: span(at, end - at) }, [
          art,
          text(
            {
              ...note,
              size: 24,
              weight: 900,
              at: [48, 47],
              anchor: "left",
              fill: color,
              motion: exit(span(end - at - 0.6, 0.25)),
            },
            date,
          ),
        ]),
      );
    }),
);
