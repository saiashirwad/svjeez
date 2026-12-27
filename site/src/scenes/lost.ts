import {
  alpha,
  circle,
  ease,
  enter,
  exit,
  font,
  group,
  length,
  line,
  linear,
  merge,
  path,
  pointAt,
  polar,
  random,
  run,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Anim, Paint, Span, Vec } from "svjeez";
import { BLIP, BULB, blip, GROUND, pivot } from "../../../examples/blip";
import { theme } from "../../../examples/theme";
import { chrome } from "./kit";

const D = 10;
const BAR = 40;

const walk = span(0.4, 3.6);
const light = span(6, 0.2);
const found = span(6.6, 0.3);
const dark = span(8.6, 0.4);

const [leap, fall] = span(found.start + 0.15, 0.16).chain(0.18);

/** Eight hops along the track, then a leap when the playhead turns up. */
const hops = walk
  .distribute(16, walk.duration / 16)
  .reduce(
    (t, half, i) =>
      i % 2 ? t.to([0, 0], half, { curve: ease.in }) : t.to([0, -10], half, { curve: ease.out }),
    track<Vec>([0, 0]),
  )
  .to([0, -14], leap)
  .to([0, 0], fall, { curve: ease.in });

const lean = span(walk.end, 0.12);
const brake = track(0).to(12, lean).to(0, span(lean.end, 0.6), { curve: ease.pop });

const look = track<Vec>([0, 0])
  .to([5, 0], span(4.7, 0.2))
  .to([-5, 0], span(5.3, 0.3))
  .to([5, 0], span(light.start, 0.25))
  .to([0, 0], span(dark.start + 0.3, 0.3));

const [sag, rise, drop, settle] = span(leap.start, 0.12).chain(0.18, 0.1, 0.4);

const wobble = track(0)
  .to(3, sag)
  .to(-2, rise, { curve: ease.inOut })
  .to(3, drop, { curve: ease.in })
  .to(0, settle, { curve: ease.pop });

const glow = track<Paint>(BLIP.yellow)
  .to("#FFF6C2", light, { curve: ease.out })
  .to(BLIP.yellow, dark, { curve: ease.out });

const round = font.system("ui-rounded", {
  fallback: ["'SF Pro Rounded'", "-apple-system", "system-ui", "sans-serif"],
});

/** How wide each label is, in ems, halfway between San Francisco and its rounded cut. Any other second is 1.12. */
const WIDTHS = new Map([
  ["1s", 0.95],
  ["404s", 2.55],
  ["?", 0.54],
  ["!", 0.33],
]);

/** `words` in the rounded system face. svjeez can't measure it to center them, so the run brings their width. */
const rounded = (words: string, size: number) => {
  const advance = ((WIDTHS.get(words) ?? 1.12) * size) / words.length;

  return run({ font: round, advances: Array.from(words, () => advance) }, words);
};

interface Stage {
  readonly size: Vec;
  /** Where the track's 0s is, how far apart its seconds are, and how many it holds. */
  readonly start: number;
  readonly gap: number;
  readonly seconds: number;
  /** Where the playhead comes to rest, out in the dark. */
  readonly rest: number;
  /** Blip's scale. */
  readonly scale: number;
  /** The labels' type size. */
  readonly type: number;
  readonly specks: number;
}

export const lost = ({ size: [W, H], start, gap, seconds, rest, scale, type, specks }: Stage) => {
  const y = Math.round(BAR + (H - BAR) * 0.63);
  const end = start + gap * seconds;

  // Blip is 66 to a side: it sets off 6 behind the playhead and stops with its front over the edge.
  const from = start - 66 * scale - 6;
  const to = end - 50 * scale;
  const bulb: Vec = [to, y - (GROUND[1] - BULB[1]) * scale];

  const aim = line(bulb, [rest, y - 30]);
  const heading = pointAt(aim, 0).angle;
  const reach = Math.min(length(aim) + 50, W - 16 - bulb[0]);
  const halfAngle = 9.74;

  const beam = path()
    .moveTo([0, 0])
    .lineTo(polar(reach, -halfAngle))
    .arcTo(reach, reach, 0, false, true, polar(reach, halfAngle))
    .close();

  const next = random(404);

  const dust = Array.from({ length: specks }, () =>
    shape({
      at: [end + 30 + next() * (W - end - 60), BAR + 24 + next() * (y - BAR - 70)],
      geometry: circle(1.2 + next() * 1.4),
      fill: theme.border,
      opacity: 0.5,
    }),
  );

  const tick = (x: number, time: string, ink: Anim<Paint> = theme.border, weight = 400) =>
    group({ at: [x, y] }, [
      shape({ geometry: line([0, 6], [0, 12]), stroke: { paint: ink, width: 1.5 } }),
      text({ size: type, weight, at: [0, 28], anchor: "baseline", fill: ink }, rounded(time, type)),
    ]);

  const mark = (glyph: string, when: Span) =>
    text(
      {
        size: type * 1.8,
        weight: 700,
        at: [to - 46 * scale, bulb[1] - 4],
        anchor: "baseline",
        fill: theme.blue,
        motion: [
          enter(when.at(0, 0.35), { from: { scale: 0 }, curve: ease.pop }),
          exit(when.at(-0.2)),
        ],
      },
      rounded(glyph, type * 1.8),
    );

  return scene(
    {
      size: [W, H],
      duration: D,
      title: "404: not on the timeline",
      desc: `Blip hops along a timeline behind its playhead. The track ends at ${seconds}s and Blip skids to a stop, but the playhead sails on into the dark. Blip looks around, lights its antenna bulb like a flashlight and finds the playhead parked far away at 404s.`,
      theme,
      still: found.start + 0.9,
    },
    () => [
      chrome([W, H], "404.ts", { bar: BAR }),
      group(
        {
          opacity: track(0)
            .to(1, span(0, 0.3))
            .to(0, span(D - 0.5, 0.5)),
        },
        [
          dust,
          shape({
            geometry: line([end + 14, y], [W - 24, y]),
            stroke: { paint: theme.raised, width: 2, cap: "round", dash: [2, 7] },
          }),
          shape({
            geometry: merge(line([start - 12, y], [end, y]), line([end, y - 9], [end, y + 9])),
            stroke: { paint: theme.border, width: 3, cap: "round" },
          }),
          Array.from({ length: seconds + 1 }, (_, i) => tick(start + i * gap, `${i}s`)),
          tick(rest, "404s", track<Paint>(theme.border).to(theme.orange, found), 700),
          shape({
            geometry: beam,
            at: bulb,
            origin: "at",
            fill: linear({
              from: [0, 0],
              to: [reach, 0],
              stops: [alpha("#FFE066", 0.6), alpha("#FFE066", 0.12)],
            }),
            rotate: track(heading - 22).to(heading, span(light.end, found.start - light.end), {
              curve: ease.inOut,
            }),
            opacity: track(0).to(1, light).to(0, dark),
          }),
          group(
            {
              at: track<Vec>([start, y])
                .to([end, y], walk, { curve: ease.linear })
                .to([rest, y], span(walk.end, 1.6)),
              opacity: track(1).to(0.18, span(walk.end, 1)).to(1, found),
            },
            [
              shape({ geometry: line([0, -30], [0, 12]), stroke: { paint: theme.text, width: 2 } }),
              shape({ geometry: circle(5), at: [0, -30], fill: theme.text }),
            ],
          ),
          pivot(
            {
              around: GROUND,
              at: [from, y - 1.5],
              motion: [
                { offset: track<Vec>([0, 0]).to([to - from, 0], walk, { curve: ease.linear }) },
                { offset: hops },
                { scale },
              ],
            },
            blip({ blinks: [5.55, 7.6], body: { rotate: brake }, look, bulb: wobble, glow }),
          ),
          mark("?", span(4.9, 1)),
          mark("!", span(found.start + 0.1, 1.6)),
        ],
      ),
    ],
  );
};

export default lost({
  size: [1056, 432],
  start: 150,
  gap: 80,
  seconds: 6,
  rest: 930,
  scale: 0.8,
  type: 13,
  specks: 16,
});
