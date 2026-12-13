import { joints, pelican } from "../../../examples/pelican-launch/rig";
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
import { required } from "../required";
import { field, paint } from "./meadow";
import { meadowLook } from "./ride";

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
    text({ ...title, size: 52, at: [600, 133], fill: paper }, "I changed eight sets of keyframes."),
    text({ ...note, at: [600, 205], fill: gold }, "I wanted Scout to reply 0.7 seconds later."),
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
      "I wrote svg-motion to set the delay in one place.",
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
    "By 2 am I’d used it to play tic-tac-toe.",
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

// The five October labs. In the first, the number in the source is the control.
const petals = around(9, moved(ellipse(12, 24), [0, -33]));
const scrub = [5, 6, 7, 8, 9];
const flowers = group([
  shape({ geometry: page, fill: night }),
  text(
    { ...note, at: [600, 115], fill: paper },
    "In a Bret Victor essay, I could drag a number in the text.",
  ),
  text({ ...note, at: [600, 165], fill: gold, size: 26 }, "Explorable Explanations, 2011"),
  text({ ...title, at: [760, 252], anchor: "right", fill: paper }, "const flowers ="),
  shape({ geometry: rect(92, 83, { radius: 15 }), at: [779, 211], fill: gold }),
  scrub.map((value, i) => {
    const shown = i === 0 ? track(1) : track(0).set(1, span(2.8 + i * 0.4));
    return text(
      {
        ...title,
        at: [825, 252],
        opacity: i === 4 ? shown : shown.set(0, span(2.8 + (i + 1) * 0.4)),
      },
      String(value),
    );
  }),
  shape({
    geometry: path.parse("M0 0L3 43L15 33L25 52L35 46L24 28L42 25Z"),
    fill: paper,
    stroke: { paint: ink, width: 3 },
    at: track<Vec>([946, 332])
      .to([810, 274], span(1.5, 1), smooth)
      .to([1008, 274], span(2.8, 1.6), even),
    motion: exit(span(5.1, 0.25)),
  }),
  shape({ geometry: path.parse("M0 517Q300 469 600 509T1200 508V675H0Z"), fill: "#186552" }),
  Array.from({ length: 9 }, (_, i) => {
    const rank = Math.abs(i - 4);
    const start = rank <= 2 ? 0.08 * rank : 3.2 + (rank - 3) * 0.8 + (i > 4 ? 0.4 : 0);
    const y = i % 2 ? -101 : -134;
    return group(
      {
        at: [600 + (i - 4) * 123, 526],
        origin: "own",
        scale: track(0).to(1, span(start, 0.4), pop),
      },
      [
        shape({
          geometry: line([0, 0], [0, y]),
          stroke: { paint: "#ABDA76", width: 8, cap: "round" },
        }),
        shape({
          geometry: path.parse(
            "M0 -25Q-48 -21 -49 -61Q-8 -62 0 -25M0 -42Q3 -82 45 -76Q41 -42 0 -42",
          ),
          fill: "#ABDA76",
        }),
        shape({
          geometry: petals,
          at: [0, y],
          fill: i % 2 ? paper : red,
          origin: "at",
          rotate: track(-35).to(12, span(start, 0.75), smooth),
        }),
        shape({ geometry: circle(21), at: [0, y], fill: gold }),
      ],
    );
  }),
  text(
    { ...note, at: [600, 603], fill: paper, motion: enter(span(4.5, 0.3)) },
    "I tried the same thing in code.",
  ),
]);

const gummies = group([
  shape({ geometry: page, fill: paper }),
  text({ ...title, at: [600, 129], size: 48 }, "Then I took the code off the screen."),
  shape({ geometry: line([90, 496], [1110, 496]), stroke: { paint: ink, width: 4 } }),
  ([red, "#6DC6A0", gold, "#A899EB", "#FA91B0"] as const).map((fill, i) => {
    const x = 208 + 196 * i;
    const start = 1.2 + Math.abs(i - 2) * 0.27;
    return group(
      {
        at: [x, 495],
        origin: "own",
        motion: {
          offset: track<Vec>([0, 0])
            .to([0, -170], span(start, 0.5), { curve: ease.out })
            .to([0, 0], span(start + 0.5, 0.5), { curve: ease.in })
            .to([0, -54], span(start + 1.1, 0.32), { curve: ease.out })
            .to([0, 0], span(start + 1.42, 0.32), { curve: ease.in }),
          scale: track<Vec>([1, 1])
            .to([1.3, 0.58], span(start - 0.4, 0.35), smooth)
            .to([0.88, 1.12], span(start, 0.17))
            .to([1, 1], span(start + 0.17, 0.4))
            .to([1.28, 0.62], span(start + 1, 0.09))
            .to([1, 1], span(start + 1.1, 0.23), pop)
            .to([1.1, 0.85], span(start + 1.74, 0.08))
            .to([1, 1], span(start + 1.82, 0.23), pop),
        },
      },
      [
        shape({
          geometry: rect(142, 156, { radius: 54 }),
          at: [-71, -156],
          fill,
          stroke: { paint: ink, width: 5 },
        }),
        shape({
          geometry: path.parse("M-49 -106Q-46 -133 -21 -134"),
          stroke: { paint: paper, width: 11, cap: "round" },
        }),
        shape({
          geometry: path.parse("M-25 -81v9M25 -81v9M-10 -60q10 12 20 0"),
          stroke: { paint: ink, width: 8, cap: "round" },
        }),
      ],
    );
  }),
  shape({
    geometry: path.parse("M0 0L3 43L15 33L25 52L35 46L24 28L42 25Z"),
    fill: ink,
    stroke: { paint: paper, width: 3 },
    at: track<Vec>([677, 247])
      .to([613, 343], span(0.15, 0.64), smooth)
      .to([613, 408], span(0.8, 0.35), smooth),
    motion: exit(span(1.16, 0.16)),
  }),
  text({ ...note, at: [600, 590] }, "You could set the squash by pulling on a gummy."),
]);

// Same quadratic flight and easing as the interactive figure on /why.
const flight = (u: number): Vec => [112 + 976 * u, 455 - 930 * u * (1 - u)];
const plane = path.parse("M-44 -28L56 0L-44 28L-27 0Z");
let position = track<Vec>(flight(0)),
  angle = track(-44);
for (let i = 1; i <= 48; i++) {
  const t = i / 48,
    u = t * (2 - t);
  const step = span(3.7 + (i - 1) / 16, 1 / 16);
  position = position.to(flight(u), step, even);
  angle = angle.to((Math.atan2(930 * (2 * u - 1), 976) * 180) / Math.PI, step, even);
}
const flightLab = group([
  shape({ geometry: page, fill: "#C2EBFE" }),
  shape({
    geometry: path.parse("M0 530Q234 344 516 495Q842 333 1200 504V675H0Z"),
    fill: "#7BCDA7",
  }),
  shape({
    geometry: path.parse("M0 543Q352 479 628 543Q908 484 1200 536V675H0Z"),
    fill: "#AADC83",
  }),
  text(
    { ...note, at: [600, 107], size: 38 },
    "Victor showed a ball’s entire bounce in one picture.",
  ),
  text({ ...note, at: [600, 156], size: 26, fill: jade }, "Learnable Programming, 2012"),
  shape({
    geometry: path.parse("M112 455Q600 -10 1088 455"),
    stroke: { paint: "#659CB7", width: 3 },
  }),
  Array.from({ length: 37 }, (_, i) => {
    const t = i / 36;
    return shape({
      geometry: circle(6),
      fill: ink,
      at: track<Vec>(flight(t)).to(flight(t * (2 - t)), span(2.1, 1.4), smooth),
      motion: enter(span(0.3 + i * 0.035, 0.18)),
    });
  }),
  group({ at: position, rotate: angle, origin: "own" }, [
    shape({ geometry: plane, fill: paper, stroke: { paint: ink, width: 5, join: "round" } }),
    shape({
      geometry: path.parse("M-27 0H56L-44 28Z"),
      fill: gold,
      stroke: { paint: ink, width: 4, join: "round" },
    }),
  ]),
  text(
    { ...note, at: [600, 594], motion: exit(span(3.4, 0.2)) },
    "I plotted the plane’s position every 1/12 of a second.",
  ),
  text(
    { ...note, at: [600, 594], motion: enter(span(3.7, 0.25)) },
    "Move the dots closer and the plane slows down.",
  ),
]);

// A two-term Fourier series. The tip and the ink share the same samples.
const trace = Array.from({ length: 181 }, (_, i): Vec => {
  const a = (i * Math.PI) / 90;
  return [
    600 + 132 * Math.cos(a) + 83 * Math.cos(4 * a),
    323 + 132 * Math.sin(a) - 83 * Math.sin(4 * a),
  ];
});
const turn = span(0.7, 4.3);
// SVG reveals a path by distance, but the two arms turn at constant angular speeds.
let distance = 0;
const distances = trace.slice(1).map(([x, y], i) => {
  const [prevX, prevY] = required(trace[i]);
  distance += Math.hypot(x - prevX, y - prevY);
  return distance;
});
const stepTime = (turn.end - turn.start) / distances.length;
let drawn = track(0);
for (const [i, length] of distances.entries()) {
  drawn = drawn.to(length / distance, span(turn.start + i * stepTime, stepTime), even);
}
const orbit = group([
  shape({ geometry: page, fill: night }),
  shape({
    geometry: circle(132),
    at: [600, 323],
    stroke: { paint: "#8596BE", width: 3, dash: [6, 9] },
  }),
  group(
    {
      at: [600, 323],
      origin: "own",
      rotate: track(0).to(360, turn, even),
      motion: exit(span(5, 0.4)),
    },
    [
      shape({ geometry: line([0, 0], [132, 0]), stroke: { paint: paper, width: 4 } }),
      shape({ geometry: circle(83), at: [132, 0], stroke: { paint: "#99DBD3", width: 3 } }),
      group({ at: [132, 0], origin: "own", rotate: track(0).to(-1800, turn, even) }, [
        shape({ geometry: line([0, 0], [83, 0]), stroke: { paint: paper, width: 4 } }),
        shape({ geometry: circle(13), at: [83, 0], fill: red }),
      ]),
    ],
  ),
  shape({
    geometry: line(...trace),
    stroke: { paint: gold, width: 8, cap: "round", join: "round" },
    draw: drawn,
  }),
  text(
    { ...note, at: [600, 601], fill: paper },
    "In the fourth lab, spinning circles traced a drawing.",
  ),
]);

const cat = group([
  shape({ geometry: page, fill: paper }),
  text({ ...title, at: [600, 139], size: 45 }, "In the fifth lab I measured length in cats."),
  shape({ geometry: ellipse(414, 20), at: [600, 474], fill: "#F1D8B2" }),
  group({ at: track<Vec>([719, 366]).to([990, 366], span(1.3, 2.2), smooth) }, [
    shape({
      geometry: path.parse("M-28 0Q90 -5 44 -82T60 -155"),
      stroke: { paint: ink, width: 47, cap: "round" },
    }),
    shape({
      geometry: path.parse("M-28 0Q90 -5 44 -82T60 -155"),
      stroke: { paint: "#F19957", width: 32, cap: "round" },
    }),
    shape({
      geometry: rect(54, 104, { radius: 24 }),
      at: [-78, 3],
      fill: "#F19957",
      stroke: { paint: ink, width: 7 },
    }),
  ]),
  group(
    {
      at: [511, 370],
      origin: "own",
      motion: {
        scale: track<Vec>([1, 1]).to([2.53, 1], span(1.3, 2.2), smooth),
        offset: track<Vec>([0, 0]).to([-105, 0], span(1.3, 2.2), smooth),
      },
    },
    [
      shape({ geometry: rect(240, 146, { radius: 66 }), at: [-10, -73], fill: "#FFB869" }),
      [64, 108, 152].map((x) =>
        shape({
          geometry: line([x, -70], [x, -28]),
          stroke: { paint: "#E87944", width: 14, cap: "round" },
        }),
      ),
    ],
  ),
  group({ at: track<Vec>([504, 336]).to([301, 336], span(1.3, 2.2), smooth) }, [
    shape({
      geometry: rect(54, 100, { radius: 24 }),
      at: [15, 37],
      fill: "#FFB869",
      stroke: { paint: ink, width: 7 },
    }),
    shape({
      geometry: path.parse(
        "M-95 -15L-94 -108L-33 -67Q0 -76 33 -67L94 -108L95 -15C118 110 -118 110 -95 -15Z",
      ),
      fill: "#FFB869",
      stroke: { paint: ink, width: 8, join: "round" },
    }),
    shape({
      geometry: path.parse(
        "M-43 -17v10M43 -17v10M-21 16Q-12 35 0 17Q12 35 21 16M-72 7L-121 0M-72 22L-118 33M72 7L121 0M72 22L118 33",
      ),
      stroke: { paint: ink, width: 7, cap: "round" },
    }),
  ]),
  text(
    { ...note, at: [600, 579], size: 28, fill: jade, motion: enter(span(3.55, 0.25)) },
    "“cursed catoids too cheap to meter”  —  @norvid-studies.bsky.social",
  ),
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
  text(
    { ...title, at: [600, 558], motion: exit(span(2.55, 0.3)) },
    "I reused the chick from the 404 page.",
  ),
  text(
    { ...title, at: [600, 558], motion: enter(span(2.9, 0.4), { from: { offset: [0, 24] } }) },
    "I called him Blip.",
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

const stitches = group([
  shape({ geometry: page, fill: "#F4D1BC" }),
  shape({ geometry: rect(90, 45, { radius: 7 }), at: [555, 56], fill: "#A77134" }),
  shape({
    geometry: circle(218),
    at: [600, 312],
    fill: night,
    stroke: { paint: "#AD5F33", width: 23 },
  }),
  shape({ geometry: circle(220), at: [600, 312], stroke: { paint: "#FFBD73", width: 10 } }),
  shape({
    geometry: path.parse(
      "M600 479Q630 387 600 274M611 404Q504 401 485 319Q571 327 611 404M613 365Q718 358 732 295Q652 296 613 365",
    ),
    stroke: { paint: "#96DCAC", width: 9, cap: "round" },
    draw: track(0).to(1, span(0.1, 1.6), even),
  }),
  Array.from({ length: 10 }, (_, i) =>
    group({ at: [600, 238], rotate: 36 * i, origin: "own" }, [
      shape({
        geometry: path.parse("M0 0C-75 -125 75 -125 0 0Z"),
        stroke: { paint: i % 2 ? red : "#FFAC9F", width: 7, cap: "round" },
        draw: track(0).to(1, span(1.65 + i * 0.25, 0.34)),
      }),
      shape({
        geometry: line([0, -20], [0, -74]),
        stroke: { paint: paper, width: 3, dash: [6, 5] },
        motion: enter(span(1.95 + i * 0.25, 0.2)),
      }),
    ]),
  ),
  shape({ geometry: circle(28), at: [600, 238], fill: gold, motion: enter(span(4.27, 0.25)) }),
  text({ ...note, at: [600, 604] }, "I made an embroidery studio that could stitch a picture."),
]);

const rider = group([
  shape({ geometry: page, fill: "#C2EBFE" }),
  shape({ geometry: circle(100), at: [974, 151], fill: gold }),
  shape({
    geometry: path.parse("M0 476Q357 298 712 455Q955 319 1200 419V675H0Z"),
    fill: "#8CD3AE",
  }),
  shape({ geometry: rect(1200, 175), at: [0, 500], fill: paper }),
  shape({ geometry: ellipse(208, 10), at: [523, 504], fill: "#CFB993" }),
  group(
    {
      at: track<Vec>([-270, 505])
        .to([480, 505], span(0, 2.4), { curve: ease.out })
        .to([1510, 505], span(6.4, 1.6), { curve: ease.in }),
      scale: 2.55,
      origin: "own",
    },
    [
      pelican({ look: meadowLook }),
      group({ motion: [enter(span(2.55, 0.25)), exit(span(6.1, 0.2))] }, [
        group({ motion: { offset: joints().knee } }, [
          text({ ...note, at: [107, -30], size: 12, anchor: "left" }, "knee"),
          shape({ geometry: circle(5), fill: gold, stroke: { paint: ink, width: 1.4 } }),
          shape({
            geometry: path.parse("M8 -3L65 -29H101M18 -2L8 -3L13 -12"),
            stroke: { paint: ink, width: 1.8, cap: "round", join: "round" },
          }),
        ]),
      ]),
    ],
  ),
  text(
    { ...note, at: [600, 590], motion: exit(span(2.5, 0.2)) },
    "I reused one pelican across an eleven-shot film.",
  ),
  text(
    { ...note, at: [600, 590], motion: enter(span(2.75, 0.3)) },
    "The same code moves the knee and the arrow.",
  ),
]);

const notes = [
  [2, 5],
  [1, 4],
  [1, 5],
  [0, 3],
  [0, 5],
  [0, 3],
  [1, 5],
  [1, 4],
] as const;
const tabs = group([
  shape({ geometry: page, fill: night }),
  text(
    { ...title, at: [600, 134], fill: paper, size: 44 },
    "I put embroidery aside to work on guitar tabs.",
  ),
  Array.from({ length: 6 }, (_, i) =>
    shape({
      geometry: line([91, 237 + i * 48], [1109, 237 + i * 48]),
      stroke: { paint: "#9BB4CF", width: 2 + i * 0.5 },
    }),
  ),
  shape({
    geometry: rect(8, 314, { radius: 4 }),
    at: track<Vec>([110, 198]).to([1090, 198], span(0.4, 4), even),
    fill: gold,
  }),
  notes.map(([string, fret], i) =>
    group({ at: [171 + i * 122, 237 + string * 48] }, [
      shape({ geometry: circle(24), fill: night }),
      shape({
        geometry: circle(26),
        fill: jade,
        motion: [enter(span(0.51 + i * 0.5, 0.12)), exit(span(1 + i * 0.5, 0.16))],
      }),
      text({ ...note, at: [0, 0], fill: paper }, String(fret)),
    ]),
  ),
  text(
    { ...note, at: [600, 583], fill: gold, motion: enter(span(2.1, 0.32)) },
    "Both apps went live that evening.",
  ),
]);

const ending = group([
  shape({ geometry: page, fill: night }),
  text(
    { ...title, at: [600, 264], size: 72, fill: paper },
    typed(track("").to("rip svjeez", span(0.2, 1.2))),
  ),
  text({ ...note, at: [600, 367], size: 28, fill: gold }, "@texoport.in  /  Bluesky"),
  text(
    { ...note, at: [600, 507], fill: paper, motion: enter(span(2.6, 0.4)) },
    "I’d started working on MotionIR.",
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
    text(
      { ...title, at: [115, 212], anchor: "left", fill: sky.letter, size: 64 },
      "I kept the site",
    ),
    text(
      {
        ...title,
        at: [115, 291],
        anchor: "left",
        fill: sky.letter,
        size: 56,
        motion: enter(span(1.65, 0.45)),
      },
      "to remember it by.",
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
      "This film is one SVG too.",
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
      "October – December 2026",
    ),
  ]),
]);

export const chapters = [
  { at: 0, date: "23 OCT 2026", name: "Strata", art: opening, color: paper },
  { at: 11, date: "23 OCT 2026", name: "Tic-tac-toe", art: grid, color: paper },
  { at: 17, date: "27 OCT 2026", name: "A new name", art: name, color: ink },
  { at: 21, date: "29 OCT 2026", name: "Lab A · Code", art: flowers, color: paper },
  { at: 29, date: "29 OCT 2026", name: "Lab B · Feel", art: gummies, color: ink },
  { at: 34, date: "29 OCT 2026", name: "Lab C · Time", art: flightLab, color: ink },
  { at: 42, date: "29 OCT 2026", name: "Lab D · Fourier", art: orbit, color: paper },
  { at: 48, date: "29 OCT 2026", name: "Lab E · Catoid", art: cat, color: ink },
  { at: 54, date: "15 NOV 2026", name: "Blip", art: arrival, color: ink },
  { at: 60, date: "24 NOV 2026", name: "Embroidery", art: stitches, color: ink },
  { at: 66, date: "28 NOV 2026", name: "The pelican", art: rider, color: ink },
  { at: 74, date: "29 NOV 2026", name: "Guitar tabs", art: tabs, color: paper },
  { at: 80, date: "2 DEC 2026", name: "MotionIR", art: ending, color: paper },
  { at: 85, date: "12 DEC 2026", name: "The meadow", art: finale, color: sky.letter },
] as const;

const duration = 97;
export default scene(
  {
    title: "Seven weeks of svjeez",
    desc: "How a change to a chat demo led to five animation labs, a cycling pelican and a guitar tab editor.",
    size: [1200, 675],
    duration,
    still: 94,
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
