import { ease, random, sampled, span, track } from "svjeez";
import type { Layer, Track, Vec } from "svjeez";
import { required } from "../../required";
import { clamp } from "../util";
import { DURATION, sub } from "./geometry";
import type { Pt } from "./geometry";
import type { Genome } from "./genome";
import type { Layout } from "./layout";
import { r1 } from "./look";
import type { Cx } from "./look";

export const MELT = span(0.6, 2.4);
const REBOUND = span(5.2, 1.4);

/** How far a melt has got at `t`: 0 before it starts, 1 at the puddle, back to 0 on the rebound. */
const meltProgress = (t: number): number => {
  if (t <= MELT.start) {
    return 0;
  }
  if (t < MELT.end) {
    return ease.at(ease.inOut, (t - MELT.start) / MELT.duration);
  }
  if (t <= REBOUND.start) {
    return 1;
  }
  if (t < REBOUND.end) {
    return 1 - ease.at(ease.pop, (t - REBOUND.start) / REBOUND.duration);
  }

  return 0;
};

export const meltOffsetAt = (d: Pt, t: number): Pt => {
  const p = meltProgress(t);

  return { x: d.x * p, y: d.y * p };
};

export const meltScaleAt = (to: number, t: number): number => 1 + (to - 1) * meltProgress(t);

export const meltMotion = (d: Pt): Layer => ({
  offset: track<Vec>([0, 0])
    .to([r1(d.x), r1(d.y)], MELT, { curve: ease.inOut })
    .to([0, 0], REBOUND, { curve: ease.pop }),
});

export const meltScale = (to: number): Layer => ({
  scale: track(1).to(to, MELT, { curve: ease.inOut }).to(1, REBOUND, { curve: ease.pop }),
});

export const sliceAt = (slice: number, w: number, t: number) => {
  const plane = (slice * 2 - 1) * 0.7 + 0.75 * Math.sin((Math.PI * 2 * t) / DURATION);

  return Math.sqrt(clamp(1 - ((w - plane) / 0.85) ** 2, 0, 1));
};

const sliced = (slice: number, w: number): Layer => ({
  scale: sampled((t) => sliceAt(slice, w, t), span(0, DURATION), {
    step: 0.1,
    precision: 2,
    tolerance: 0.03,
  }),
});

export const meltBy = (lay: Layout, p: Pt) => sub(lay.melt(p), p);

/** Leg `i` swings about its hip once a second, each leg on its own phase. */
export const walkRotateAt = (g: Genome, i: number, t: number): number => {
  const phase = (i * 0.19 + (i % 2) * 0.5) % 1;
  const swing = 20 - Math.min(10, g.legs);
  const tt = ((t % 1) + 1) % 1;

  return swing * Math.sin(Math.PI * 2 * (tt - phase));
};

export const walk = (g: Genome, i: number): Layer => ({
  rotate: sampled((t) => walkRotateAt(g, i, t), span(0, 1), {
    step: 0.05,
    precision: 1,
    tolerance: 0.8,
  }).loop(1),
});

const wagValues = (g: Genome, i: number): ReadonlyArray<number> => {
  const next = random(`tail${g.seed}-${i}`);

  return Array.from({ length: 4 }, () => 13 * (next() * 2 - 1));
};

export const wag = (g: Genome, i: number): Layer => {
  const v = wagValues(g, i);
  let rotate = track(required(v[0]));

  for (let k = 1; k < v.length; k++) {
    rotate = rotate.to(required(v[k]), span(k - 1, 1));
  }

  return { rotate: rotate.to(required(v[0]), span(3, 1)).loop(4) };
};

export const wagRotateAt = (g: Genome, i: number, t: number): number => {
  const v = wagValues(g, i);
  const tt = ((t % 4) + 4) % 4;
  const k = Math.floor(tt);
  const from = required(v[k]);
  const to = required(v[(k + 1) % v.length]);

  return from + (to - from) * ease.at(ease.out, tt - k);
};

export const partMotion = (cx: Cx, p: Pt, w: number): Layer | undefined =>
  cx.f.liquid ? meltMotion(meltBy(cx.lay, p)) : cx.f.four ? sliced(cx.g.slice, w) : undefined;

/** The girth's breathing multiplier over the loop: a gentle swell, a liquid swell, or the 4d slice's travelling plane. */
export const breathing = (cx: Cx): Track<number> => {
  const { f, g } = cx;

  if (f.four) {
    return sampled(
      (t) => (1 + 0.05 * Math.sin((Math.PI * 2 * t) / 2)) * (0.35 + 0.65 * sliceAt(g.slice, 0, t)),
      span(0, DURATION),
      { step: 0.1, precision: 2, tolerance: 0.02 },
    );
  }

  if (f.liquid) {
    return track(1).to(1.3, MELT, { curve: ease.inOut }).to(1, REBOUND, { curve: ease.pop });
  }

  return track(1)
    .to(1.07, span(0, 2), { curve: ease.inOut })
    .to(1, span(0, 2).chain(2)[1], { curve: ease.inOut })
    .loop(4);
};
