import { google } from "@svjeez/fonts";
import {
  around,
  circle,
  ease,
  ellipse,
  group,
  moved,
  path,
  polygon,
  sampled,
  scene,
  shape,
  span,
  text,
  tokens,
  track,
  wiggle,
} from "svjeez";
import type { Paint, Span, Vec } from "svjeez";
import { BLIP, BULB, blip, GROUND, jumps, pivot } from "../../../examples/blip";

const D = 6;

const scenery = tokens({
  light: { sky: "#D6ECF5", far: "#B4E0BB", hill: "#8FCF9A", stem: "#4F9E66" },
  dark: { sky: "#151A2B", far: "#1C2C25", hill: "#24392F", stem: "#3F7A55" },
});

const STARS: Array<Vec> = [
  [120, 90],
  [300, 160],
  [520, 70],
  [700, 140],
  [880, 60],
  [1180, 220],
  [80, 300],
];

const FIREFLIES: Array<Vec> = [
  [700, 330],
  [860, 420],
  [960, 300],
  [640, 260],
  [1040, 470],
];

const hops = jumps([
  { land: 1, height: 50 },
  { land: 2.2, height: 30 },
  { land: 4, height: 60 },
]);

/** A figure eight around the flower's head. */
const flutter = sampled(
  (t): Vec => {
    const turn = (2 * Math.PI * t) / D;

    return [880 + 150 * Math.sin(turn), 340 + 70 * Math.sin(2 * turn)];
  },
  span(0, D),
  { tolerance: 1 },
);

/** From `rest` to `peak` over the first span, and back over the second. */
const pulse = (rest: number, peak: number, [there, back]: [Span, Span]) =>
  track(rest).to(peak, there, { curve: ease.inOut }).to(rest, back, { curve: ease.inOut });

export default scene(
  {
    fonts: { sans: await google("JetBrains Mono", { weight: 700 }) },
    size: [1280, 720],
    duration: D,
    title: "Blip by day and by night",
    desc: "In light mode Blip bounces beside an open flower under the sun while a butterfly loops around. In dark mode, in the same file, it sleeps under the moon with its bulb as a night-light, Zs drifting up, the flower closed and fireflies blinking.",
    theme: scenery,
    // The page rests on this frame and plays from 0s when pointed at, so it stays close to the start.
    still: 0.3,
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: scenery.sky }),
    shape({ scheme: "light", geometry: circle(70), at: [220, 150], fill: BLIP.yellow }),
    group({ scheme: "dark" }, [
      STARS.map((at, i) => {
        const [dim, shine] = span(i * 0.7, 0.4).chain(0.6);

        return shape({
          geometry: circle(2.5),
          at,
          fill: "#EEF1FF",
          opacity: track(1).to(0.3, dim).to(1, shine),
        });
      }),
      shape({ geometry: circle(64), at: [1060, 150], fill: "#F3ECD2" }),
      // subtract() can't cut across an edge, so a disc of sky makes the crescent.
      shape({ geometry: circle(56), at: [1088, 128], fill: scenery.sky }),
    ]),
    shape({
      geometry: path.parse("M0 520C260 450 520 470 760 500S1100 470 1280 480V720H0Z"),
      fill: scenery.far,
    }),
    shape({
      geometry: path.parse("M0 600C300 560 700 570 1280 600V720H0Z"),
      fill: scenery.hill,
    }),
    group(
      {
        at: [880, 590],
        origin: "at",
        motion: wiggle({ rotate: 5 }, { seed: "flower", rate: 0.8, curve: ease.inOut }),
      },
      [
        shape({
          geometry: path.parse("M0 0C-20 -90 20 -150 0 -210"),
          stroke: { paint: scenery.stem, width: 8, cap: "round" },
        }),
        shape({ geometry: ellipse(26, 10), at: [-26, -90], rotate: -25, fill: scenery.stem }),
        group({ scheme: "light", at: [0, -210] }, [
          shape({ geometry: around(6, moved(ellipse(15, 24), [0, -26])), fill: "#FF8FB1" }),
          shape({ geometry: circle(16), fill: BLIP.yellow }),
        ]),
        shape({
          scheme: "dark",
          geometry: path.parse("M0 -40C22 -20 18 10 0 14C-18 10 -22 -20 0 -40Z"),
          at: [0, -210],
          fill: "#C76B8A",
        }),
      ],
    ),
    // Awake or asleep, Blip is placed once, so the two line up when the page slides one over the other.
    pivot({ around: GROUND, at: [640, 590], motion: { scale: 1.25 } }, [
      group(
        { scheme: "light" },
        blip({
          blinks: [1.6, 4.6],
          body: { offset: hops.body },
          stretch: hops.stretch,
          bulb: hops.bulb,
          look: track<Vec>([5, -3]),
          feet: {},
        }),
      ),
      group({ scheme: "dark" }, [
        group(
          {
            at: BULB,
            opacity: pulse(0.25, 0.5, span(0, 3).chain(3)),
            scale: pulse(0.9, 1.1, span(0, 3).chain(3)),
          },
          [
            shape({ geometry: circle(48), fill: "#FFC94D", opacity: 0.16 }),
            shape({ geometry: circle(27.2), fill: "#FFD76B", opacity: 0.3 }),
          ],
        ),
        pivot(
          {
            around: GROUND,
            motion: { scale: pulse(1, 1.035, span(0, 1.5).chain(1.5)).loop(3) },
          },
          [
            blip({ glow: track<Paint>("#FFF3B0"), feet: {} }),
            // blip() always draws its eyes, so the lids cover them in its own yellow.
            [84, 124].map((x) =>
              group({ at: [x, 110] }, [
                shape({ geometry: ellipse(10, 12), fill: BLIP.yellow }),
                shape({
                  geometry: path.parse("M-8 0Q0 7 8 0"),
                  stroke: { paint: BLIP.ink, width: 3.5, cap: "round" },
                }),
              ]),
            ),
          ],
        ),
      ]),
    ]),
    group({ scheme: "light", at: flutter }, [
      shape({
        geometry: polygon([0, 0], [-22, -18], [-18, 10], [0, 0], [18, 10], [22, -18]),
        fill: "#7C9CFF",
        scale: pulse(1, 0.3, span(0, 0.12).chain(0.12)).loop(0.24),
      }),
      shape({ geometry: ellipse(3, 9), fill: "#2B2B3A" }),
    ]),
    group({ scheme: "dark" }, [
      // Not in Blip's scaled frame: there, Chrome draws the sleeping Blip soft in the page's poster.
      [0, 1, 2].map((i) => {
        const [rise, drift] = span(i * 2, 0.8).chain(1.2);

        return text(
          {
            size: 28 + i * 8,
            at: [697.5, 475],
            fill: "#CFD8FF",
            motion: {
              offset: track<Vec>([0, 0])
                .to([30, -50], rise)
                .to([70, -130], drift, { curve: ease.in }),
              opacity: track(0).to(1, rise).to(0, drift, { curve: ease.in }),
            },
          },
          "z",
        );
      }),
      FIREFLIES.map((at, i) =>
        shape({
          geometry: circle(4),
          at,
          fill: "#FFF3B0",
          opacity: pulse(0.2, 1, span(i * 0.8, 0.6).chain(0.9)),
          motion: wiggle({ offset: [30, 24] }, { seed: `fly-${i}`, rate: 0.5, curve: ease.inOut }),
        }),
      ),
    ]),
  ],
);
