import { circle, ease, group, line, path, rect, scene, shape, span, track } from "svjeez";
import type { Vec } from "svjeez";
import { defaults, param } from "svjeez/params";
import type { Values } from "svjeez/params";

export const params = {
  sky: param.color("#BFE6FF"),
  sun: param.color("#FFC23D"),
  petal: param.color("#FF5D8F"),
  grass: param.color("#3C9D5D"),
  flowers: param.count(5, { min: 1, max: 12, label: "how many" }),
  gap: param.number(85, { min: 16, max: 160, step: 1, label: "px apart" }),
  stagger: param.seconds(0.18, { max: 0.4, label: "s between flowers" }),
  beat: param.seconds(1, { min: 0.5, max: 3, step: 0.05, label: "s per pulse" }),
  rise: param.easing(ease.bezier(0.2, 0.8, 0.2, 1)),
  pop: param.easing(ease.bezier(0.3, 1.8, 0.5, 1)),
};

export default (p: Values<typeof params> = defaults(params)) =>
  scene({ size: [480, 300], duration: 6, title: "Meadow" }, () =>
    group([
      shape({ id: "sky", geometry: rect(480, 300), fill: p.sky }),
      shape({
        id: "sun",
        geometry: circle(34),
        at: [360, 90],
        fill: p.sun,
        motion: {
          offset: track<Vec>([0, 160])
            .to([0, 0], span(0, 1.4), { curve: p.rise })
            .to([0, 160], span(5.2, 0.8), { curve: ease.in }),
        },
      }),
      Array.from({ length: p.flowers }, (_, i) =>
        group(
          { at: [240 + (i - (p.flowers - 1) / 2) * p.gap, 240] },
          group(
            {
              id: `flower-${i}`,
              motion: {
                offset: track<Vec>([0, 120])
                  .to([0, 0], span(0.8, 0.6).shift(i * p.stagger), { curve: p.pop })
                  .to([0, 120], span(4.8, 0.4), { curve: ease.in }),
              },
            },
            [
              shape({
                geometry: line([0, 0], [0, -64]),
                stroke: { paint: p.grass, width: 5, cap: "round" },
              }),
              shape({
                id: `petal-${i}`,
                geometry: circle(16),
                at: [0, -70],
                fill: p.petal,
                motion: {
                  scale: track(1).to(1.3, span(0, 0.12)).to(1, span(0.4, 0.12)).loop(p.beat),
                },
              }),
            ],
          ),
        ),
      ),
      shape({
        id: "ground",
        geometry: path.parse("M0 236Q120 206 240 236T480 236V300H0Z"),
        fill: p.grass,
      }),
    ]),
  );
