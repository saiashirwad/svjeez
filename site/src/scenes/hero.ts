import { required } from "../required.ts";
import { align, group, stack, ease, enter, exit, ref, scene, span, track, wiggle } from "svjeez";
import type { Span, Vec, Layer, Layers } from "svjeez";

import { mono, theme } from "../../../examples/theme";
import { BLIP, blip, GROUND, pivot, flashes, flight, jumps } from "../../../examples/blip";
import type { Hop } from "../../../examples/blip";
import { BAR, codeLine, listing, ROW, selection, squiggle, editorWindow, word } from "./editor";
import { burst, cloud, hills, kite, skyView, stars, sun, scenery, summit } from "./landscape";

const W = 936;
const H = 452;
const D = 14;

const SOURCE = `scene(opts, () => [
  sun({ motion: glow }),
  hills({ motion: rise }),
  kite({ motion: flutter }),
  cloud({ motion: drift }),
])`;

const NIGHT = SOURCE.replace("sun", "moon");

/** The windows' size, and the sky under the picture window's title bar. */
const WINDOW: Vec = [420, 320];
const SKY: Vec = [WINDOW[0] - 2, WINDOW[1] - BAR - 2];

/** Where each piece of the picture sits in the sky: the kite by its tail, Blip's hand on the string. */
const SUN: Vec = [340, 62];
const KITE: Vec = [90, 114];
const CLOUD: Vec = [220, 54];
const HILL = summit(SKY[1]);
const HAND: Vec = [HILL[0] - 10, HILL[1] - 10];
const RISE: Vec = [210, SKY[1] - 50];
const KITE_MIDDLE: Vec = [KITE[0], KITE[1] - 34];

const STARS: Array<Vec> = [
  [40, 30],
  [160, 22],
  [270, 40],
  [390, 120],
  [30, 140],
];

const BEAT = 1.4;
/** Four spans of `over` seconds, one `BEAT` after another from `start`. */
const beats = (start: number, over: number): [Span, Span, Span, Span] => {
  const nth = (i: number) => span(start + i * BEAT, over);

  return [nth(0), nth(1), nth(2), nth(3)];
};

const lines = beats(1.55, 0.35);
const marks = beats(2.2, 0.25);
const pops = beats(2.32, 0.45);

/** Each piece settles a moment after it pops, and its extras follow: rays and stars, the far hill, the string, the drift. */
const [sunUp, hillsUp, kiteUp, cloudUp] = beats(2.62, 0.45);

const landings = marks.map((m) => m.start);
const finale = 7.9;
const out = span(D - 0.7, 0.3);

const hops: Array<Hop> = [
  ...landings.map((land, i) => ({ land, height: i === 0 ? 40 : 90 })),
  { land: finale, height: 220 },
  { land: finale + 2.4, height: 40 },
  { land: finale + 3.5, height: 40 },
];

const [editor, code, sky] = [ref(), ref(), ref()];
const words = ["sun", "rise", "kite", "drift"].map((text) => word(code, SOURCE, text));
const moon = word(code, NIGHT, "moon");

/** Blip stands on each word's middle, its feet a little above the baseline, and last on the hill. */
const stops = [
  ...words.map(({ baseline, width }) => baseline.map(([x, y]): Vec => [x + width / 2, y - 14])),
  sky.topLeft.map(([x, y]): Vec => [x + HILL[0], y + HILL[1]]),
];

/** The picture's `i`th piece pops in after its word, and out a beat after the one before it. */
const popped = (i: number): Array<Layer> => [
  enter(required(pops[i]), { from: { scale: 0 }, curve: ease.pop }),
  exit(out.shift(i * 0.06), { to: { scale: 0 }, curve: ease.in }),
];

const glow = popped(0);
const flutter = [...popped(2), wiggle({ rotate: 7 }, { seed: "kite", rate: 2 })];

const drift = [
  ...popped(3),
  {
    offset: track<Vec>([0, 0]).to([-36, 0], span(cloudUp.start, D - 0.8 - cloudUp.start), {
      curve: ease.inOut,
    }),
  },
];

const arrive = (when: Span): Layers => enter(when, { from: { offset: [0, -10] }, curve: ease.pop });

/** The closing line rides under the last line in, starting where the second line will be. */
const closing = lines.reduce(
  (t, when, i) => t.to([0, -(lines.length - 1 - i) * ROW], when.shift(-0.3), { curve: ease.inOut }),
  track<Vec>([0, -lines.length * ROW]),
);

const jumping = jumps(hops);

const travel = stops.reduce(
  (t, stop, i) => t.to(stop, flight(required(hops[i])), { curve: ease.linear }),
  track<Vec>([0, 0]).set(
    editor.topRight.map(([x, y]): Vec => [x - 60, y]),
    span(0),
  ),
);

const look = hops
  .slice(0, stops.length)
  .reduce(
    (t, { land }, i) =>
      i === stops.length - 1
        ? t.to([5, -6], span(land + 0.2, 0.3), { curve: ease.inOut })
        : t
            .to([6, -1], span(land + 0.1, 0.25))
            .to([0, 2], span(land + 0.75, 0.3), { curve: ease.inOut }),
    track<Vec>([0, 2]),
  );

/** Blip pops in at the top and out at the end, at 0.4 of its own size. */
const appear: Layers = [
  { scale: 0.4 },
  enter(span(0.05, 0.35), { from: { scale: 0 }, curve: ease.pop }),
  exit(span(out.start + 0.15, 0.25), { to: { scale: 0 }, curve: ease.in }),
];

const march = track(0).to(-12, span(0, 0.9), { curve: ease.linear }).loop(0.9);

const source = SOURCE.split("\n");
const night = NIGHT.split("\n");

export default scene(
  {
    fonts: { sans: mono },
    size: [W, H],
    duration: D,
    title: "Blip hops down a scene's source and builds its picture",
    desc: "A few lines of svjeez source fill in one at a time. Blip hops down them word by word, and each word it lands on pops into the picture beside it as what it names: a sun, or a moon at night, hills, a kite and a cloud. Blip jumps onto the hill, holds the kite string, and everything clears for the next round.",
    theme: { ...theme, ...scenery },
    still: finale + 0.6,
  },
  () =>
    group([
      align({ place: "center" }, selection({ size: [W - 10, H - 10], march })),
      align(
        { place: "bottom", inset: 28 },
        stack({ direction: "row", gap: 40 }, [
          editorWindow(
            { handle: editor, size: WINDOW, title: "scene.ts" },
            listing({ handle: code, motion: exit(span(out.start, 0.4), { curve: ease.in }) }, [
              codeLine({
                key: "line0",
                source: required(source[0]),
                motion: enter(span(0.1, 0.3)),
              }),
              group({ key: "line1", motion: arrive(lines[0]) }, [
                codeLine({ source: required(source[1]), scheme: "light" }),
                codeLine({ source: required(night[1]), scheme: "dark" }),
              ]),
              lines.slice(1).map((when, i) =>
                codeLine({
                  key: `line${i + 2}`,
                  source: required(source[i + 2]),
                  motion: arrive(when),
                }),
              ),
              codeLine({
                key: "line5",
                source: required(source[5]),
                motion: [enter(span(0.1, 0.3)), { offset: closing }],
              }),
            ]),
          ),
          editorWindow(
            { size: WINDOW, title: "scene.svg" },
            skyView({ handle: sky, size: SKY }, [
              hills({ size: SKY, rise: [pops[1], hillsUp], out }),
              sun({ at: SUN, motion: glow, shine: sunUp, out }),
              stars({ points: STARS, when: sunUp, out }),
              kite({
                at: KITE,
                motion: flutter,
                hand: HAND,
                string: span(kiteUp.start, 0.6),
                out,
              }),
              cloud({ at: CLOUD, motion: drift }),
              burst({
                bursts: [SUN, RISE, KITE_MIDDLE, CLOUD].map((at, i) => ({
                  at,
                  when: required(pops[i]),
                })),
                angles: [0, 45, 90, 135, 180, 225, 270, 315],
                reach: 52,
              }),
            ]),
          ),
        ]),
      ),
      squiggle({
        under: required(words[0]),
        color: scenery.sun,
        draw: marks[0],
        out,
        scheme: "light",
      }),
      squiggle({ under: moon, color: scenery.sun, draw: marks[0], out, scheme: "dark" }),
      [scenery.hill, BLIP.cheek, scenery.mist].map((color, i) =>
        squiggle({
          under: required(words[i + 1]),
          color,
          draw: required(marks[i + 1]),
          out,
        }),
      ),
      burst({
        bursts: marks.map((mark, i) => ({ at: required(stops[i]), when: span(mark.start, 0.35) })),
        angles: [-160, -125, -55, -20],
        reach: 22,
      }),
      group(
        { at: travel, origin: "at", motion: appear },
        pivot(
          { around: GROUND, at: [0, 0] },
          blip({
            blinks: [1.2, 4.6, finale + 0.9],
            body: { offset: jumping.body },
            stretch: jumping.stretch,
            bulb: jumping.bulb,
            glow: flashes(landings),
            look,
            feet: {},
          }),
        ),
      ),
    ]),
);
