import { group, ease, scene, span, track } from "svjeez";
import type { Paint, Vec } from "svjeez";
import { lettering, casual } from "@svjeez/fonts/handwriting";
import { theme } from "../../../examples/theme";
import { BLIP, blip, GROUND, pivot, jumps, waddle } from "../../../examples/blip";

const W = 420;
const H = 148;
const D = 8;

/** Blip's scale in the cues, and where its feet stand. */
export const S = 0.38;
const HOME: Vec = [W / 2, 84];

/** The marker the cues write in. */
export const hand = await casual();

const legs = [span(0.3, 1.2), span(3.1, 1.4), span(6.8, 0.9)] as const;
const walks = [waddle(legs[0], 5), waddle(legs[1], 7), waddle(legs[2], 4)];

/** Out to the right, back past home to the left, and home again, in Blip's own units. */
const travel = track<Vec>([0, 0])
  .to([100 / S, 0], legs[0], { curve: ease.linear })
  .to([-100 / S, 0], legs[1], { curve: ease.linear })
  .to([0, 0], legs[2], { curve: ease.linear });

const hops = jumps([
  { land: 2.6, height: 70 },
  { land: 6.0, height: 36 },
]);

const turn = span(2.15, 0.42);
const spin = track(0).to(360, turn, { curve: ease.inOut }).set(0, span(turn.end));

const [fall, bounce] = span(4.55, 0.2).chain(0.1);

const trip = track(0)
  .to(-72, fall, { curve: ease.in })
  .to(-64, bounce, { curve: ease.out })
  .to(0, span(bounce.end + 0.35, 0.45), { curve: ease.pop });

const look = track<Vec>([0, 0])
  .to([6, 0], span(0.2, 0.2))
  .to([-2, 5], span(1.6, 0.2))
  .to([-6, 0], span(3.0, 0.2))
  .to([0, 4], span(5.3, 0.2))
  .to([6, 0], span(6.7, 0.2))
  .to([0, 0], span(7.6, 0.3));

const flash = span(2.3, 0.1);
const glow = track<Paint>(BLIP.yellow).to("#FFF3B0", flash).to(BLIP.yellow, span(flash.end, 0.5));

export default scene(
  {
    size: [W, H],
    duration: D,
    title: "Play with svjeez",
    desc: "The words play with svjeez are handwritten while Blip, the svjeez mascot, waddles, hops and spins, trips and picks itself up above them.",
    theme,
    still: D - 0.01,
  },
  () =>
    group([
      lettering({
        font: hand,
        text: "play with svjeez",
        width: W,
        y: 128,
        from: 0.3,
        ink: theme.text,
      }),
      pivot(
        { around: GROUND, at: HOME, motion: [{ scale: S }, { offset: travel }] },
        group(
          { motion: { offset: hops.body } },
          pivot(
            { around: [GROUND[0], 110], motion: { rotate: spin } },
            pivot(
              { around: [44, GROUND[1] + 4], motion: { rotate: trip } },
              blip({
                blinks: [1.7, 5.4, 7.3],
                body: walks.flatMap((w) => w.body),
                stretch: hops.stretch,
                bulb: hops.bulb,
                glow,
                look,
                feet: {
                  left: walks.map((w) => w.feet.left),
                  right: walks.map((w) => w.feet.right),
                },
              }),
            ),
          ),
        ),
      ),
    ]),
);
