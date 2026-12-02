import {
  circle,
  ease,
  enter,
  exit,
  group,
  path,
  rect,
  ride,
  scene,
  sequence,
  shape,
  shown,
  span,
  timeline,
  tokens,
  track,
  wiggle,
} from "svjeez";

const theme = tokens({
  light: {
    background: "#FFFFFF",
    border: "#6B7280",
    blue: "#0A6CFF",
    green: "#1A7F37",
    orange: "#D95D00",
    magenta: "#C2185B",
    cyan: "#007A87",
  },
  dark: {
    background: "#090A0C",
    border: "#8B949E",
    blue: "#64D2FF",
    green: "#3FB950",
    orange: "#FF9F43",
    magenta: "#FF5CA8",
    cyan: "#5CE1E6",
  },
});

const t = timeline({ ride: 2, bars: 1, pulse: 1.5, steps: { dot: 1, ring: 1.2 } }, { gap: 0.2 });

const route = path().moveTo([20, 90]).curveTo([60, 10], [140, 10], [180, 90]);
const run = track(0).to(1, t.ride, { curve: ease.inOut });

export default scene(
  {
    size: [200, 120],
    timeline: t,
    title: "Timing patterns",
    desc: "A dot rides a curve while bars cascade in, followed by a pulse and two steps on their own clocks.",
    theme,
    // `svjeez frames timing.ts --times ride,pulse` takes the stage names.
    still: t.pulse,
    loop: false,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      shape({ geometry: route, stroke: { paint: theme.border, width: 2 }, draw: run }),
      shape({
        geometry: circle(5),
        fill: theme.blue,
        motion: [ride(route, run, { turn: true }), enter(t.ride.at(0, 0.2))],
      }),
      // A stage's span splits as any span does: three bars, evenly spread across the bars stage.
      ...t.bars.distribute(3, 0.4).map((when, i) =>
        shape({
          key: `bar${i}`,
          geometry: rect(20, 8, { radius: 3 }),
          at: [20 + i * 26, 100],
          fill: theme.green,
          motion: enter(when, { from: { offset: [0, 8] } }),
        }),
      ),
      shape({
        key: "pulse",
        geometry: circle(4),
        offset: [100, 60],
        fill: theme.orange,
        scale: track.keyframes([
          [0, 0],
          [t.pulse.start, 0],
          [t.pulse.start + 0.3, 1.6, ease.pop],
          [t.pulse.start + 0.7, 1],
        ]),
        motion: wiggle({ offset: [2, 2] }, { seed: "pulse" }),
      }),
      // shown() fades a node in at the start of a stage and out at its end.
      shape({
        geometry: rect(30, 6, { radius: 2 }),
        at: [130, 100],
        fill: theme.magenta,
        opacity: shown(t.pulse),
      }),
      // A sequence() is a self-contained clip: its children count seconds from the start of its stage.
      sequence(
        { when: t.steps.dot },
        shape({
          key: "s1",
          geometry: circle(3),
          offset: [150, 26],
          fill: theme.cyan,
          motion: exit(span(0.5, 0.3)),
        }),
      ),
      sequence(
        { when: t.steps.ring },
        shape({
          key: "s2",
          geometry: circle(3),
          offset: [165, 26],
          fill: theme.cyan,
          motion: enter(span(0, 0.3)),
        }),
      ),
      // The footer spans the whole timeline, so it never needs a hand-summed total.
      shape({
        key: "footer",
        geometry: path().moveTo([20, 114]).lineTo([180, 114]),
        stroke: { paint: theme.border, width: 2 },
        draw: track(0).to(1, span(0, t.end), { curve: ease.linear }),
      }),
    ]),
);
