import { required } from "../../required";
import { circle, ease, ellipse, path, sampled, shape, span, track } from "svjeez";
import type { Child, Vec } from "svjeez";
import { r1 } from "./look";
import type { Cx } from "./look";
import { MELT, meltScale } from "./motions";
import { INK } from "./palette";

export const ghost = (cx: Cx, bodyD: string): Child =>
  cx.f.four &&
  shape({
    geometry: path.parse(bodyD),
    stroke: { paint: "#7B5CFF", width: cx.lay.G, cap: "round" },
    opacity: 0.18,
    motion: {
      offset: sampled(
        (t): Vec => [14 * Math.cos((Math.PI * 2 * t) / 4), 10 * Math.sin((Math.PI * 4 * t) / 4)],
        span(0, 4),
        { step: 0.1, precision: 1, tolerance: 1 },
      ).loop(4),
    },
  });

export const drips = (cx: Cx): Child => {
  const { lay, pal, ink, rand } = cx;
  const { G, frames } = lay;

  return (
    cx.f.liquid &&
    Array.from({ length: 6 }, (_, i) => {
      const fr = required(frames[Math.floor(rand() * frames.length)]);
      const p = lay.melt(fr.p);
      const at = MELT.start + 0.8 + i * 0.55;
      const fall = Math.max(16, lay.floor - p.y + G * 0.2);
      const [form, drop, pop] = span(at, 0.25).chain(0.45, 0.15);

      return shape({
        geometry: circle(r1(Math.max(3, G * 0.12))),
        at: [r1(p.x), r1(p.y + G * 0.35)],
        fill: pal.base,
        stroke: { paint: ink, width: 1.5 },
        motion: {
          opacity: track(0).to(1, form).to(0, pop),
          offset: track<Vec>([0, 0]).to([0, r1(fall)], drop, { curve: ease.in }),
          scale: track(0.4).to(1, form).to(1.6, pop),
        },
      });
    })
  );
};

export const shadow = (cx: Cx): Child => {
  const { g, f, lay } = cx;
  const { G, spine } = lay;
  const width = Math.max(...spine.map((p) => p.x)) - Math.min(...spine.map((p) => p.x)) + G;

  const stand = Math.max(
    0,
    ...lay.legs.map((l) =>
      Math.cos((l.angle * Math.PI) / 180) > 0.3
        ? l.length * Math.cos((l.angle * Math.PI) / 180)
        : 0,
    ),
  );

  return (
    g.plan === "line" &&
    shape({
      geometry: ellipse(r1(width * 0.52), r1(G * 0.22 + 3)),
      at: [r1(lay.center.x), r1(lay.floor + stand - 2)],
      fill: INK,
      opacity: f.liquid ? 0.16 : 0.08,
      motion: f.liquid ? meltScale(1.35) : undefined,
    })
  );
};
