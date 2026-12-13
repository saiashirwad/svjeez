import { ease, ellipse, group, path, sampled, shape, span, track, wiggle } from "svjeez";
import type { Child } from "svjeez";
import { required } from "../../required";
import { clamp } from "../util";
import { blinkAt, Eye, Speech } from "./bits";
import { Face } from "./face";
import { DURATION, sub } from "./geometry";
import { wordFor, speechSize } from "./layout";
import { r1 } from "./look";
import type { Cx } from "./look";
import { meltScale, partMotion, wag, walk } from "./motions";
import { INK } from "./palette";
import { QUIRK_AT } from "./quirk";
import { Tail } from "./tail";

export const legs = (cx: Cx): Array<Child> => {
  const { g, f, lay, pal, ink, rand } = cx;

  return lay.legs.map((l, i) => {
    const paw = g.pattern === "socks" ? "#FFFFFF" : f.hoofed ? INK : pal.base;

    return group({ at: [r1(l.at.x), r1(l.at.y)] }, [
      group({ motion: partMotion(cx, l.at, (rand() - 0.5) * 2) }, [
        group({ rotate: r1(l.angle), origin: "own" }, [
          group({ origin: "own", motion: [walk(g, i), f.liquid && meltScale(0.25)] }, [
            shape({
              geometry: path.parse(`M0 0V${r1(l.length)}`),
              stroke: { paint: ink, width: r1(l.width + 4.5), cap: "round" },
            }),
            shape({
              geometry: path.parse(`M0 0V${r1(l.length)}`),
              stroke: { paint: pal.base, width: r1(l.width), cap: "round" },
            }),
            shape({
              geometry: ellipse(r1(l.width * 0.78), r1(l.width * 0.55)),
              at: [0, r1(l.length)],
              fill: paw,
              stroke: { paint: ink, width: 2 },
            }),
          ]),
        ]),
      ]),
    ]);
  });
};

export const tails = (cx: Cx): Array<Child> =>
  cx.lay.tails.map((t, i) =>
    group({ at: [r1(t.at.x), r1(t.at.y)] }, [
      group({ motion: partMotion(cx, t.at, (cx.rand() - 0.5) * 2) }, [
        group({ rotate: r1(t.angle), origin: "own" }, [
          Tail({
            cx,
            length: t.length,
            width: t.width,
            seed: `${cx.g.seed}-${i}`,
            wag: wag(cx.g, i),
          }),
        ]),
      ]),
    ]),
  );

export const bodyEyes = (cx: Cx): Array<Child> =>
  cx.lay.bodyEyes.map((e, i) =>
    group({ motion: partMotion(cx, e, (cx.rand() - 0.5) * 2) }, [
      Eye({
        cx,
        x: e.x,
        y: e.y,
        r: e.r,
        look: wiggle(
          { offset: [e.r * 0.3, 0] },
          { seed: `be${i}${cx.g.seed}`, rate: 1.5, period: 4 },
        ),
        blink: blinkAt(cx),
      }),
    ]),
  );

export const heads = (cx: Cx): Array<Child> => {
  const { g, f, lay, pal, ink, rand } = cx;

  const spin =
    g.quirk === "spin"
      ? { rotate: track(0).to(360, span(QUIRK_AT.spin, 1), { curve: ease.inOut }) }
      : undefined;

  return lay.heads.map((h, i) => {
    const look = wiggle({ rotate: 11 }, { seed: `head${g.seed}${i}`, rate: 0.9, period: 4 });

    const orbit = lay.orbit
      ? {
          offset: sampled(
            (t) => {
              const a = (Math.PI * 2 * t) / DURATION + (Math.PI * 2 * i) / lay.heads.length;

              return [
                required(lay.orbit).rx * Math.cos(a),
                required(lay.orbit).ry * Math.sin(a),
              ] as const;
            },
            span(0, DURATION),
            { step: 0.1, precision: 1, tolerance: 1 },
          ),
        }
      : undefined;

    const vanish =
      g.quirk === "hat" && i === 0
        ? {
            scale: track(1)
              .set(0.001, span(QUIRK_AT.at + 0.75))
              .to(1, span(QUIRK_AT.back, 0.5), { curve: ease.pop }),
          }
        : undefined;

    const meow = 0.9 + i * 0.45;
    const neck = h.neck && sub(h.neck, h.at);

    return group({ at: [r1(h.at.x), r1(h.at.y)] }, [
      group({ motion: [orbit, partMotion(cx, h.at, (rand() - 0.5) * 2), vanish] }, [
        neck && [
          shape({
            geometry: path.parse(`M0 0L${r1(neck.x)} ${r1(neck.y)}`),
            stroke: { paint: ink, width: r1(h.r * 0.7 + 4.5), cap: "round" },
          }),
          shape({
            geometry: path.parse(`M0 0L${r1(neck.x)} ${r1(neck.y)}`),
            stroke: { paint: pal.base, width: r1(h.r * 0.7), cap: "round" },
          }),
        ],
        group({ origin: "own", motion: [i === 0 ? spin : undefined, look] }, [
          Face({ cx, r: h.r, face: h.face, eyes: g.eyes, ears: g.ears, seed: `${i}` }),
        ]),
        group({ at: [r1(h.face * h.r * 0.55), r1(-h.r * (1.45 + f.hat * 0.9))] }, [
          Speech({ cx, text: wordFor(g, i), size: speechSize(h.r), delay: meow }),
        ]),
      ]),
    ]);
  });
};

export const headless = (cx: Cx): Child => {
  const { g, lay } = cx;
  const mid = required(lay.frames[Math.floor(lay.frames.length / 2)]);

  return (
    lay.heads.length === 0 &&
    group({ at: [r1(mid.p.x), r1(mid.p.y - lay.G * 0.9)] }, [
      group({ motion: partMotion(cx, mid.p, 0) }, [
        Speech({
          cx,
          text: `(${wordFor(g, 0)})`,
          size: clamp(lay.G * 0.45, 12, 22),
          delay: 1.2,
        }),
      ]),
    ])
  );
};
