import { circle, ease, group, path, rect, sampled, scene, shape, span, track } from "svjeez";
import type { Scene, Vec } from "svjeez";
import { end, fly, when } from "./flight";
import type { Flight, Pt } from "./flight";

const launch = 0.4;
const from: Pt = [-30, 215];

const legs: Flight["legs"] = [
  { to: [150, 80], over: 1.5, feel: 0.5 },
  { to: [300, 175], over: 1.2, feel: 0 },
  { to: [450, 70], over: 1.4, feel: -0.4 },
  { to: [680, 125], over: 1.6, feel: 0.3 },
];

const duration = 8;

const trees: Array<Pt> = [
  [90, 232],
  [250, 238],
  [372, 246],
  [560, 236],
];

/** A damped swing about rest over one second: twelve steps, each reversing and shrinking. */
const shake = (at: number, amplitude: number) => {
  const count = 12;

  let rotate = track(0);

  for (let k = 1; k <= count; k++) {
    rotate = rotate.to(
      (k % 2 ? -1 : 1) * amplitude * (1 - k / count),
      span(at + (k - 1) / count, 1 / count),
      {
        curve: ease.linear,
      },
    );
  }

  return rotate;
};

export const buildPlane = (flight: Flight): Scene => {
  const landed = end(flight);
  const puffs = Array.from({ length: 60 }, (_, k) => flight.launch + k * 0.12).filter(
    (t) => t < landed,
  );
  const riding = sampled.all(
    (t) => {
      const f = fly(flight, t);

      return { offset: [f.x, f.y] as Vec, rotate: f.rotate };
    },
    span(0, duration),
    { step: 1 / 60, tolerance: 0.5 },
  );

  return scene(
    {
      size: [640, 300],
      duration,
      title: "Paper plane",
      desc: "A paper plane loops over hills, trees shiver as it passes and birds scatter.",
    },
    (canvas) => [
      shape({ geometry: canvas.rect, fill: "#CFE8FF" }),
      shape({ geometry: circle(30), at: [540, 70], fill: "#FFD66B" }),
      shape({
        geometry: path.parse("M0 230Q160 170 330 225T640 210V300H0Z"),
        fill: "#A8D8B0",
      }),
      shape({
        geometry: path.parse("M0 262Q200 236 420 258T640 250V300H0Z"),
        fill: "#5FB27F",
      }),
      trees.map(([x, y]) => {
        const t = when(flight, x);
        const close = t === undefined ? 0 : Math.max(0, 1 - Math.abs(fly(flight, t).y - y) / 150);

        return group(
          {
            at: [x, y],
            origin: "at",
            motion: t !== undefined && close > 0.05 ? { rotate: shake(t, 24 * close) } : undefined,
          },
          [
            shape({ geometry: rect(4, 16), at: [-2, 0], fill: "#6B4A32" }),
            shape({ geometry: circle(14), at: [0, -4], fill: "#2F7A4E" }),
          ],
        );
      }),
      [0, 1, 2].map((k) => {
        const t = when(flight, 470 + 12 * k);

        return shape({
          geometry: path.parse("M0 0l4 3 4-3"),
          at: [464 + 12 * k, 250 - k],
          stroke: { paint: "#24324A", width: 1.6, cap: "round", join: "round" },
          motion:
            t === undefined
              ? undefined
              : [
                  {
                    offset: track<Vec>([0, 0])
                      .to([40 + 20 * k, -110 - 14 * k], span(t, 1.2), { curve: ease.in })
                      .set([0, 0], span(duration - 0.5)),
                  },
                  {
                    opacity: track(1)
                      .to(0, span(t, 1.2), { curve: ease.in })
                      .to(1, span(duration - 0.5, 0.4)),
                  },
                ],
        });
      }),
      puffs.map((t) => {
        const f = fly(flight, t);
        // A puff grows from radius 5 to 12 before it fades.
        if (f.x < -12 || f.x > 652 || f.y < -12 || f.y > 312) {
          return null;
        }

        return shape({
          geometry: circle(5),
          at: [f.x, f.y],
          fill: "#FFFFFF",
          motion: [
            {
              opacity: track(0)
                .to(0.9, span(t, 0.1))
                .to(0, span(t + 0.1, 1)),
            },
            {
              scale: track(0.5)
                .to(1, span(t, 0.1))
                .to(2.4, span(t + 0.1, 1)),
            },
          ],
        });
      }),
      group({ motion: { offset: riding.offset, rotate: riding.rotate } }, [
        shape({
          geometry: path.parse("M-19 -12L22 0L-19 12L-11 0Z"),
          fill: "#FFFFFF",
          stroke: { paint: "#24324A", width: 2, join: "round" },
        }),
      ]),
    ],
  );
};

export default () => buildPlane({ launch, from, legs });
