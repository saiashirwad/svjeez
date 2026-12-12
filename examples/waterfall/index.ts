import { enter, exit, group, line, rect, scene, shape, span, text, track } from "svjeez";
import { geist } from "../fonts/faces.ts";
import { theme as t } from "../colors.ts";

// Illustrative timings in milliseconds. One scale drives both rows and their clocks.
const phases = ["Lookup", "Origin", "Transfer"];
const colors = [t.magenta, t.orange, t.blue];
const visit = (row: readonly [number, number, number]) => ({
  row,
  total: row.reduce((a, b) => a + b, 0),
});
const first = visit([10, 200, 30]);
const next = visit([10, 0, 30]);
const max = Math.max(first.total, next.total);
const px = 510 / max;
const seconds = 2.4 / max;
export const timing = group([
  text(
    { at: [36, 55], anchor: "left", size: 26, weight: 600, fill: t.text },
    "Time to load map.svg",
  ),
  phases.map((phase, i) =>
    group({ at: [38 + 158 * i, 106] }, [
      shape({ geometry: rect(16, 16, { radius: 4 }), at: [0, -8], fill: colors[i] }),
      text({ at: [25, 0], anchor: "left", size: 18, fill: t.text }, phase),
    ]),
  ),
  [0, 1, 2, 3, 4].map((i) =>
    group({ at: [40 + 127.5 * i, 194] }, [
      shape({
        geometry: line([0, 0], [0, 145]),
        stroke: { paint: t.border, width: 1, dash: [3, 5] },
      }),
      text({ at: [0, 164], size: 16, anchor: "center", fill: t.text }, String((i * max) / 4)),
    ]),
  ),
  group({ motion: [enter(span(0, 0.2))] }, [
    [first, next].map(({ row, total }, i) => {
      const start = i === 0 ? 0.45 : 3.3;
      const at = 165 + i * 105;
      const end = start + total * seconds;
      return group({ at: [40, at] }, [
        text({ size: 21, anchor: "left", fill: t.text }, i === 0 ? "First visit" : "Next visit"),
        ...row.map((ms, j) => {
          const elapsed = row.slice(0, j).reduce((a, b) => a + b, 0);
          if (!ms) {
            return null;
          }
          return shape({
            geometry: rect(Math.max(0.5, ms * px - 2), 36, { radius: 4 }),
            at: [px * elapsed, 27],
            origin: "at",
            scale: track([0, 1] as const).to([1, 1], span(start + elapsed * seconds, ms * seconds)),
            fill: colors[j],
          });
        }),
        text(
          {
            at: [510, 0],
            size: 22,
            weight: 600,
            anchor: "right",
            fill: t.text,
            motion: enter(span(end, 0.2)),
          },
          total + " ms",
        ),
      ]);
    }),
    text(
      {
        at: [40, 409],
        anchor: "left",
        size: 24,
        weight: 600,
        fill: t.text,
        motion: enter(span(3.85 + next.total * seconds, 0.35)),
      },
      "Skipping the origin saves " + (first.total - next.total) + " ms.",
    ),
  ]),
]);
export default scene(
  {
    title: "Where did the time go?",
    desc: "Two sample requests share a time scale. Change the phase durations in the source and the segments, animation and totals update together.",
    size: [600, 450],
    duration: 7,
    still: 5.6,
    fonts: { sans: geist },
    theme: t,
  },
  (c) => [
    shape({ geometry: c.rect, fill: t.background }),
    group({ motion: exit(span(6.55, 0.35)) }, timing),
  ],
);
