import { required } from "../required.ts";
import { lettering } from "@svjeez/fonts/handwriting";
import { group, shape, circle, ease, path, rect, scene, span, track } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { theme } from "../../../examples/theme";
import { BLIP, blip, GROUND, pivot, jumps } from "./blip";
import { S, hand } from "./cue";

const W = 420;
const H = 148;
const D = 6;
const HOME: Vec = [120, 84];
const DECK: Vec = [270, 80];

const bar = (x: number, y: number, height: number) =>
  shape({
    key: `bar${x}`,
    geometry: rect(5, height, { radius: 1.5 }),
    at: [x, y],
    anchor: "top-left",
    fill: theme.green,
  });

/** What each card shows, drawn about the middle of its bottom edge. */
const PICTURES: ReadonlyArray<SceneElement> = [
  group([
    shape({ geometry: circle(8), offset: [0, -26], fill: BLIP.yellow }),
    shape({
      geometry: path.parse("M-12 -8H12"),
      stroke: { paint: theme.border, width: 2, cap: "round" },
    }),
  ]),
  shape({
    geometry: path.parse("M-13 -20Q-6 -32 0 -20T13 -20"),
    stroke: { paint: theme.blue, width: 3, cap: "round" },
  }),
  group([bar(-11, -22, 14), bar(-3, -30, 22), bar(5, -17, 9)]),
];

const FANS = [-24, 0, 24];
const dealt = Array.from({ length: PICTURES.length }, (_, i) => span(0.5 + i * 0.25, 0.4));
const gather = span(4.9, 0.45);

const hops = jumps([
  { land: 2.2, height: 40 },
  { land: 3.5, height: 30 },
]);

const look = track<Vec>([0, 0]).to([6, -3], span(0.4, 0.3)).to([0, 0], span(4.8, 0.3));

export default scene(
  {
    size: [W, H],
    duration: D,
    title: "Browse examples",
    desc: "The words browse examples are handwritten while Blip, the svjeez mascot, fans out a hand of little picture cards and hops with delight.",
    theme,
    still: 2,
  },
  () =>
    group([
      lettering({
        font: hand,
        text: "browse examples",
        width: W,
        y: 128,
        from: 0.3,
        ink: theme.text,
      }),
      PICTURES.map((picture, i) =>
        pivot(
          {
            around: DECK,
            motion: {
              rotate: track(0)
                .to(required(FANS[i]), required(dealt[i]), { curve: ease.pop })
                .to(0, gather, { curve: ease.inOut }),
              offset: track<Vec>([0, 0])
                .to([(i - 1) * 26, 0], required(dealt[i]), { curve: ease.pop })
                .to([0, 0], gather, { curve: ease.inOut }),
            },
          },
          group({ offset: DECK }, [
            shape({
              geometry: rect(40, 56, { radius: 6 }),
              at: [-20, -56],
              anchor: "top-left",
              fill: theme.surface,
              stroke: { paint: theme.raised, width: 1.5 },
            }),
            picture,
          ]),
        ),
      ),
      pivot(
        { around: GROUND, at: HOME, motion: { scale: S } },
        blip({
          blinks: [1.4, 4.2],
          body: { offset: hops.body },
          stretch: hops.stretch,
          bulb: hops.bulb,
          look,
          feet: {},
        }),
      ),
    ]),
);
