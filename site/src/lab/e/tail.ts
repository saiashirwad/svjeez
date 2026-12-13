import { circle, group, path, shape, wiggle } from "svjeez";
import type { Child, Layer } from "svjeez";
import { blinkAt, Eye, Speech } from "./bits";
import { Face } from "./face";
import { tailTip } from "./layout";
import { r1 } from "./look";
import type { Cx } from "./look";

export const Tail = ({
  cx,
  length: Lt,
  width: tw,
  seed,
  wag,
}: {
  cx: Cx;
  length: number;
  width: number;
  seed: string;
  wag: Layer;
}): Child => {
  const { g, pal, ink, rand, lay } = cx;
  const c = Lt * 0.22;
  const d = `M0 0C${r1(c)} ${r1(-Lt * 0.35)} ${r1(-c * 1.4)} ${r1(-Lt * 0.6)} ${r1(c * 0.4)} ${r1(-Lt * 0.86)}S${r1(c * 1.5)} ${r1(-Lt * 1.04)} ${r1(c * 1.1)} ${r1(-Lt)}`;
  const tip = tailTip(Lt);

  const stroke = (dd: string, w: number): Child => [
    shape({
      geometry: path.parse(dd),
      stroke: { paint: ink, width: r1(w + 4.5), cap: "round" },
    }),
    shape({
      geometry: path.parse(dd),
      stroke: { paint: pal.base, width: r1(w), cap: "round" },
    }),
    g.pattern === "tabby" &&
      shape({
        geometry: path.parse(dd),
        stroke: {
          paint: pal.dark,
          width: r1(w * 0.85),
          cap: "butt",
          dash: [r1(w * 0.5), r1(w * 0.9)],
        },
      }),
  ];

  let end: Child;

  if (g.tip === "tuft") {
    end = shape({
      geometry: circle(r1(tw * 0.85)),
      at: [r1(tip.x), r1(tip.y)],
      fill: pal.dark,
      stroke: { paint: ink, width: 2 },
    });
  } else if (g.tip === "eye") {
    end = Eye({
      cx,
      x: tip.x,
      y: tip.y,
      r: tw * 1.25,
      look: wiggle({ offset: [tw * 0.4, 0] }, { seed: `tail${seed}`, rate: 2, period: 2 }),
      blink: blinkAt(cx),
    });
  } else if (g.tip === "kitten") {
    const kr = Math.max(9, lay.G * 0.32);
    end = group({ at: [r1(tip.x), r1(tip.y - kr * 0.6)] }, [
      group(
        {
          origin: "own",
          motion: wiggle({ rotate: 18 }, { seed: `kit${seed}`, rate: 1.5, period: 4 }),
        },
        [Face({ cx, r: kr, face: 1, eyes: 2, ears: 2, seed: `k${seed}`, mini: true })],
      ),
      group({ at: [r1(kr * 0.8), r1(-kr * 1.4)] }, [
        Speech({ cx, text: "mew", size: Math.max(10, kr * 0.8), delay: 3.3 + rand() * 0.6 }),
      ]),
    ]);
  } else {
    const branch = (a: number, i: number): Child =>
      group(
        { at: [r1(tip.x), r1(tip.y)], rotate: a, origin: "own" },
        group(
          {
            origin: "own",
            motion: wiggle({ rotate: 20 }, { seed: `fork${seed}${i}`, rate: 2, period: 2 }),
          },
          [
            stroke(
              `M0 0C${r1(Lt * 0.06)} ${r1(-Lt * 0.12)} ${r1(-Lt * 0.06)} ${r1(-Lt * 0.2)} 0 ${r1(-Lt * 0.3)}`,
              tw * 0.7,
            ),
            shape({
              geometry: circle(r1(tw * 0.6)),
              at: [0, r1(-Lt * 0.3)],
              fill: pal.dark,
              stroke: { paint: ink, width: 1.6 },
            }),
          ],
        ),
      );

    end = [-38, 34].map(branch);
  }

  return group({ origin: "own", motion: wag }, [stroke(d, tw), end]);
};
