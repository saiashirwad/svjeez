import { circle, ease, enter, exit, group, rect, scene, shape, span, text, track } from "svjeez";
import type { Curve, SceneElement, Span, Vec } from "svjeez";
import { mono, theme } from "../theme";

const wobble = ease.spring({ stiffness: 150, damping: 11 });
const pop = ease.spring({ stiffness: 260, damping: 14 });

const HOME: Vec = [24, 60];

const STOPS: ReadonlyArray<readonly [point: Vec, move: Span]> = [
  [[130, 22], span(0.4, 0.6)],
  [[220, 92], span(1, 0.6)],
  [[296, 40], span(1.6, wobble.settle)],
];

const BACK = span(4.2, wobble.settle);

const route = (curve: Curve) => {
  let at = track(HOME);

  for (const [stop, move] of STOPS) {
    at = at.to(stop, move, { curve });
  }

  return at.to(HOME, BACK, { curve });
};

const lane = ({
  y,
  label,
  curve,
}: {
  readonly y: number;
  readonly label: string;
  readonly curve: Curve;
}): SceneElement =>
  group({ at: [24, y] }, [
    shape({
      geometry: rect(320, 116, { radius: 10 }),
      fill: theme.surface,
      stroke: { paint: theme.border, width: 1 },
    }),
    text({ size: 12, at: [12, 20], anchor: "baseline-left", fill: theme.muted }, label),
    ...[HOME, ...STOPS.map(([point]) => point)].map((stop) =>
      shape({ geometry: circle(9), at: stop, stroke: { paint: theme.border, width: 1.5 } }),
    ),
    shape({ geometry: circle(7), at: route(curve), fill: theme.blue }),
  ]);

const card = (): SceneElement =>
  group(
    {
      at: [380, 92],
      motion: [
        enter(span(0.5, 0.2)),
        { scale: track(0.2).to(1, span(0.5, pop.settle), { curve: pop }) },
        exit(span(5.3, 0.4), { to: { scale: 0.9 }, curve: ease.in }),
      ],
    },
    [
      shape({
        geometry: rect(120, 96, { radius: 10 }),
        fill: theme.raised,
        stroke: { paint: theme.border, width: 1.5 },
      }),
      shape({ geometry: circle(12), at: [26, 28], fill: theme.magenta }),
      shape({
        geometry: rect(56, 6, { radius: 3 }),
        at: [46, 20],
        fill: theme.text,
      }),
      shape({
        geometry: rect(40, 6, { radius: 3 }),
        at: [46, 32],
        fill: theme.muted,
      }),
      shape({
        geometry: rect(96, 6, { radius: 3 }),
        at: [12, 58],
        fill: theme.border,
      }),
      shape({
        geometry: rect(72, 6, { radius: 3 }),
        at: [12, 72],
        fill: theme.border,
      }),
    ],
  );

export default scene(
  {
    fonts: { sans: mono },
    size: [520, 300],
    duration: 6,
    title: "Springs",
    desc: "A dot springs between three targets, each move starting before the last lands, beside the same moves with ease.out. A card pops in on a springy scale.",
    theme,
    still: 3,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      lane({ y: 24, label: "ease.spring", curve: wobble }),
      lane({ y: 160, label: "ease.out", curve: ease.out }),
      card(),
    ]),
);
