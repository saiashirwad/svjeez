import { circle, group, path, rect, scene, shape, text } from "svjeez";
import { ease, enter, span, track } from "svjeez";
import type { Vec } from "svjeez";

const lanterns = [
  { x: 110, y: 170, light: "#FF9F5A", at: 0.2 },
  { x: 240, y: 140, light: "#FF5D8F", at: 0.8 },
  { x: 370, y: 180, light: "#FFD166", at: 1.4 },
] as const;

const rise = enter(span(0.3, 1.6), {
  from: { offset: [0, 90] },
  curve: ease.bezier(0.2, 0.7, 0.2, 1),
});

const bob = (at: number) =>
  track<Vec>([0, 0])
    .to([0, -14], span(at, 1.1), { curve: ease.inOut })
    .to([0, 0], span(at + 1.1, 1.1), { curve: ease.inOut })
    .repeat({ until: 4 });

const glow = (at: number) => ({
  scale: track(1)
    .to(1.5, span(at, 0.5), { curve: ease.pop })
    .to(1, span(at + 0.9, 0.5), { curve: ease.out })
    .repeat({ until: 4 }),
  opacity: track(0.45)
    .to(0.85, span(at, 0.5), { curve: ease.pop })
    .to(0.45, span(at + 0.9, 0.5), { curve: ease.out })
    .repeat({ until: 4 }),
});

const stars = [
  { x: 60, y: 40, r: 1.5 },
  { x: 150, y: 70, r: 2 },
  { x: 330, y: 36, r: 1.5 },
  { x: 420, y: 80, r: 2 },
];

export default () =>
  scene(
    {
      size: [480, 320],
      duration: 4,
      title: "Lanterns",
      desc: "Three lanterns bob over a harbour.",
    },
    () => [
      shape({ geometry: rect(480, 320), fill: "#1B1633" }),
      group({ opacity: track(0).to(1, span(0, 0.2)).to(0, span(3.6, 0.4)) }, [
        stars.map((s, i) =>
          shape({
            geometry: circle(s.r),
            at: [s.x, s.y],
            fill: "#E8E1FF",
            motion: enter(span(0.2 + i * 0.25, 0.6)),
          }),
        ),
        shape({ geometry: circle(28), at: [384, 88], fill: "#F4EFD8", motion: rise }),
        shape({ geometry: path.parse("M0 232Q120 204 240 232T480 232V320H0Z"), fill: "#2B2150" }),
        lanterns.map((l) =>
          group({ motion: { offset: bob(l.at) } }, [
            shape({
              geometry: path.parse("M0 0V22"),
              at: [l.x, l.y - 40],
              stroke: { paint: "#6D5FA8", width: 2 },
            }),
            shape({
              geometry: circle(30),
              at: [l.x, l.y],
              fill: l.light,
              motion: glow(l.at + 0.3),
            }),
            shape({
              geometry: rect(24, 36, { radius: 6 }),
              at: [l.x, l.y],
              anchor: "center",
              fill: l.light,
            }),
            shape({
              geometry: rect(16, 5, { radius: 2 }),
              at: [l.x, l.y - 19.5],
              anchor: "center",
              fill: "#2B2150",
            }),
          ]),
        ),
        shape({
          geometry: path.parse("M60 268H420"),
          stroke: { paint: "#4A3F7A", width: 2, cap: "round" },
          draw: track(0).to(1, span(1.6, 1.2)),
        }),
        text(
          {
            at: [240, 296],
            anchor: "center",
            font: "mono",
            size: 13,
            fill: "#CFC6F0",
            motion: enter(span(2.2, 0.8), { from: { offset: [0, 8] } }),
          },
          "harbour lights",
        ),
      ]),
    ],
  );
