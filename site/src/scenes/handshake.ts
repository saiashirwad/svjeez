import { sequence } from "@svjeez/diagrams";
import { google } from "@svjeez/fonts";
import {
  alpha,
  around,
  center,
  circle,
  ease,
  exit,
  group,
  line,
  merge,
  moved,
  path,
  polar,
  rect,
  scene,
  shape,
  shown,
  text,
  timeline,
  track,
} from "svjeez";
import type { Color, Paint, Span, Track, Vec } from "svjeez";
import { BLIP, blip, GROUND, jumps, pivot } from "../../../examples/blip";
import { mono, theme } from "../../../examples/theme";
import { chrome } from "./kit";

/** A diagram has to measure its labels, which rules out the system font of the window's title. Inter looks the closest. */
const sans = await google.family("Inter", [{ weight: 400 }, { weight: 600 }], { ligatures: false });
const monoBold = await google("JetBrains Mono", { weight: 600, ligatures: false });

const BEAT = 1.25;

/** Each row of the diagram shares a stage with what Blip does about it, so the two stay together. */
const t = timeline({
  hop: 0.6,
  open: BEAT,
  ask: BEAT,
  send: BEAT,
  play: BEAT,
  cheer: 2.9,
  leave: 0.5,
});

/** The act, in its own units: Blip and the README stand on the floor, and the file drops from the cloud into its slot. */
const FLOOR = 250;
const HOME: Vec = [80, FLOOR];
const SLOT: Vec = [225, 190];
const CDN: Vec = [360, 64];

const wake = t.ask.at(0.75, 0.1);
const [jolt, calm] = t.ask.at(0.75, 0.12).chain(0.35);

const cloud = group(
  {
    at: CDN,
    motion: {
      offset: track<Vec>([0, 0]).to([0, -8], jolt).to([0, 0], calm, { curve: ease.pop }),
    },
  },
  [
    shape({
      geometry: path.parse(
        "M-60 18C-80 18 -80 -10 -60 -13C-60 -36 -29 -44 -16 -26C-5 -49 34 -47 36 -18C60 -23 72 6 52 18Z",
      ),
      fill: theme.cyan,
      opacity: 0.22,
    }),
    shape({
      geometry: path.parse("M-14 0Q-10 3 -6 0M6 0Q10 3 14 0"),
      stroke: { paint: theme.muted, width: 2, cap: "round" },
      opacity: track(1).to(0, wake),
    }),
    group(
      { opacity: track(0).to(1, wake) },
      [-10, 10].map((x) => shape({ geometry: circle(2.5), at: [x, -1], fill: theme.text })),
    ),
    text({ font: mono, size: 12, at: [0, 34], anchor: "baseline", fill: theme.muted }, "CDN"),
  ],
);

const playing = t.from(t.play.at(0.1), t.cheer);
const [rise, fall] = playing.at(0.1, 0.3).chain(0.3);

/** What hello.svg plays in the README: a sun turns and a ball bounces. */
const hello = group({ opacity: shown(playing, { fade: 0.2 }) }, [
  shape({
    geometry: merge(circle(9), around(8, moved(rect(4, 17, { radius: 2 }), [-2, -17]))),
    at: [50, 84],
    fill: theme.yellow,
    rotate: track(0).to(180, playing.at(0, 3.95), { curve: ease.linear }),
  }),
  shape({
    geometry: circle(7),
    at: [100, 118],
    fill: theme.red,
    motion: {
      offset: track<Vec>([0, 0]).to([0, -26], rise).to([0, 0], fall, { curve: ease.in }).repeat(4),
    },
  }),
]);

const readme = group(
  {
    at: [SLOT[0], FLOOR],
    anchor: "bottom",
    origin: "at",
    motion: { scale: track(0).to(1, t.open.at(0.05, 0.45), { curve: ease.pop }) },
  },
  [
    shape({ geometry: rect(150, 154, { radius: 10 }), fill: theme.surface }),
    text({ font: mono, size: 11, at: [14, 22], fill: theme.muted }, "README.md"),
    shape({
      geometry: rect(90, 5, { radius: 2.5 }),
      at: [14, 34],
      fill: theme.border,
      opacity: 0.5,
    }),
    shape({ geometry: rect(118, 80, { radius: 6 }), at: [16, 54], fill: theme.raised }),
    hello,
  ],
);

interface Toss {
  readonly label: string;
  readonly width: number;
  readonly fill: Color;
  readonly from: Vec;
  readonly to: Vec;
  readonly flight: Span;
  /** How far the arc rises above the straight way there. */
  readonly lift: number;
  readonly opacity: Track<number>;
}

const toss = ({ label, width, fill, from, to, flight, lift, opacity }: Toss) => {
  const half = flight.duration / 2;
  const [up, down] = flight.at(0, half).chain(half);

  return center(
    {
      at: track(from).to(to, flight, { curve: ease.inOut }),
      anchor: "center",
      width,
      height: 26,
      radius: 8,
      fill,
      opacity,
      motion: {
        offset: track<Vec>([0, 0]).to([0, -lift], up).to([0, 0], down, { curve: ease.in }),
      },
    },
    text({ font: monoBold, size: 12, fill: theme.background }, label),
  );
};

const request = toss({
  label: "GET",
  width: 46,
  fill: theme.blue,
  from: SLOT,
  to: CDN,
  flight: t.ask.at(0.1, 0.7),
  lift: 50,
  opacity: shown(t.ask.at(0.1, 0.75), { fade: 0.1 }),
});

const file = toss({
  label: "hello.svg",
  width: 88,
  fill: theme.green,
  from: CDN,
  to: SLOT,
  flight: t.send.at(0.1, 0.8),
  lift: 30,
  opacity: shown(t.send.at(0.1, 1.05), { fade: 0.15 }),
});

const burst = t.cheer.at(0.4, 0.5);

const sparks = [-150, -110, -70, -30].map((deg, i) =>
  shape({
    geometry: circle(4),
    at: [HOME[0], FLOOR - 70],
    fill: i % 2 ? theme.yellow : theme.green,
    motion: {
      offset: track<Vec>([0, 0]).to(polar(44, deg), burst),
      opacity: track(0).set(1, burst).to(0, burst),
    },
  }),
);

const hops = jumps([
  { land: t.open.start - 0.05, height: 24 },
  { land: t.ask.start + 0.15, height: 30 },
  { land: t.cheer.start + 0.35, height: 70 },
  { land: t.cheer.start + 1.4, height: 50 },
]);

const actor = pivot(
  { around: GROUND, at: HOME, motion: { scale: 0.5 } },
  blip({
    blinks: [t.open.start + 0.6, t.send.start + 0.9, t.cheer.start + 0.9],
    body: { offset: hops.body },
    stretch: hops.stretch,
    bulb: hops.bulb,
    glow: track<Paint>(BLIP.yellow)
      .to("#FFF3B0", t.play.at(0.2, 0.15), { curve: ease.out })
      .to(BLIP.yellow, t.play.at(0.95, 0.4), { curve: ease.out }),
    look: track<Vec>([0, 0])
      .to([6, 2], t.open.at(0.1, 0.25))
      .to([6, -6], t.ask.at(0, 0.25))
      .to([6, 2], t.send.at(0.3, 0.25))
      .to([0, 0], t.cheer.at(0, 0.25)),
    feet: {},
  }),
);

interface Cut {
  readonly size: Vec;
  readonly textSize: number;
  /** Where the middle of the diagram goes. */
  readonly middle: Vec;
  /** The ends of the line between the diagram and the act. */
  readonly split: readonly [Vec, Vec];
  readonly act: { readonly at: Vec; readonly scale: number };
}

/** The diagram and Blip acting it out, in one window. */
export const handshake = ({ size, textSize, middle, split, act }: Cut) => {
  const diagram = sequence(
    {
      actors: { you: "You", img: "<img>", cdn: { label: "CDN", role: "store" } },
      messages: [
        ["you", "img", "open README"],
        ["img", "cdn", "GET hello.svg"],
        ["cdn", "img", "1 file, 949 B", { reply: true }],
        { note: "img", text: "plays CSS keyframes" },
        ["img", "you", "animation", { reply: true }],
      ],
    },
    {
      font: sans,
      textSize,
      weight: 600,
      reveal: {
        "message-1": t.open,
        "message-2": t.ask,
        "message-3": t.send,
        "note-4": t.play,
        "message-5": t.cheer,
      },
      colors: {
        background: theme.background,
        text: theme.text,
        line: theme.muted,
        // Only the note takes the accent, and its outline is softer than an actor's.
        accent: alpha(theme.yellow, 0.7),
        roles: { task: theme.blue, store: theme.magenta },
      },
    },
  );

  return scene(
    {
      size,
      timeline: t,
      title: "A sequence diagram, acted out",
      desc: "A sequence diagram plays message by message while Blip acts it out beside it: it opens a README, sends GET hello.svg up to a sleepy CDN cloud that wakes up, catches the file as it drops into the README, watches it play, and cheers.",
      theme,
      still: t.cheer.at(-0.5),
    },
    () => [
      chrome(size, "sequence.ts"),
      shape({ geometry: line(...split), stroke: { paint: theme.raised, width: 1 } }),
      group({ motion: exit(t.leave) }, [
        group({ at: middle, anchor: "center" }, diagram.node),
        group({ ...act, origin: "at" }, [cloud, readme, request, file, sparks, actor]),
      ]),
    ],
  );
};

export default handshake({
  size: [1032, 360],
  textSize: 13,
  middle: [250, 200],
  split: [
    [500, 40],
    [500, 360],
  ],
  act: { at: [522, 46], scale: 1.1 },
});
