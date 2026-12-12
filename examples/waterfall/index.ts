import {
  ease,
  path,
  enter,
  exit,
  group,
  line,
  rect,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import { heading, meadow, narrator, round, t } from "../meadow.ts";

// Illustrative timings in milliseconds. One scale drives both rows and their clocks.
const phases = ["Lookup", "Origin", "Transfer"];
const colors = ["#A065D8", "#FA7454", "#088675"] as const;
const visit = (row: readonly [number, number, number]) => ({
  row,
  total: row.reduce((a, b) => a + b, 0),
});
const first = visit([10, 200, 30]);
const next = visit([10, 0, 30]);
const max = Math.max(first.total, next.total);
const px = 510 / max;
const seconds = 2.4 / max;
const race = group([
  phases.map((phase, i) =>
    group({ at: [91 + 150 * i, 108] }, [
      shape({ geometry: rect(16, 16, { radius: 4 }), at: [0, -8], fill: colors[i] }),
      text({ at: [25, 0], anchor: "left", size: 19, weight: 700, fill: t.ink }, phase),
    ]),
  ),
  [0, 1, 2, 3, 4].map((i) =>
    group({ at: [40 + 127.5 * i, 173] }, [
      shape({
        geometry: line([0, 0], [0, 107]),
        stroke: { paint: t.border, width: 1, dash: [3, 5] },
      }),
      text(
        { at: [0, 122], size: 18, weight: 900, anchor: "center", fill: t.ink },
        String((i * max) / 4),
      ),
    ]),
  ),
  group({ motion: enter(span(0, 0.2)) }, [
    [first, next].map(({ row, total }, i) => {
      const start = i === 0 ? 0.45 : 3.3;
      const at = 146 + i * 90;
      const end = start + total * seconds;
      return group({ at: [40, at] }, [
        text({ size: 23, anchor: "left", fill: t.ink }, i === 0 ? "First visit" : "Next visit"),
        shape({ geometry: rect(510, 32, { radius: 10 }), at: [0, 20], fill: t.trackBed }),
        ...row.map((ms, j) => {
          const elapsed = row.slice(0, j).reduce((a, b) => a + b, 0);
          if (!ms) {
            return null;
          }
          return shape({
            geometry: rect(Math.max(0.5, ms * px - 2), 32, { radius: 8 }),
            at: [px * elapsed, 20],
            origin: "at",
            scale: track([0, 1] as const).to(
              [1, 1],
              span(start + elapsed * seconds, ms * seconds),
              { curve: ease.linear },
            ),
            fill: colors[j],
          });
        }),
        group(
          {
            at: track([0, 36] as const).to([total * px, 36], span(start, total * seconds), {
              curve: ease.linear,
            }),
            motion: enter(span(0, 0.18)),
          },
          [
            shape({
              geometry: path.parse("M-32 -18L9 0L-32 17L-22 0Z"),
              fill: "#FFFDF2",
              stroke: { paint: "#253348", width: 3, join: "round" },
            }),
            shape({ geometry: line([-22, 0], [6, 0]), stroke: { paint: "#253348", width: 2.5 } }),
          ],
        ),
        text(
          {
            at: [510, 0],
            size: 22,
            weight: 900,
            anchor: "right",
            fill: t.ink,
            motion: enter(span(end, 0.2)),
          },
          total + " ms",
        ),
      ]);
    }),
  ]),
]);
export const timing = (loop: boolean) => {
  const ask = track(1).to(0, span(3.55 + next.total * seconds, 0.2));
  return group([
    meadow("lilac", 7),
    heading("Race for map.svg"),
    group({ motion: loop ? exit(span(6.65, 0.35)) : undefined }, race),
    narrator(
      [1, 4.2],
      [
        text(
          {
            size: 23,
            weight: 900,
            anchor: "center",
            fill: t.ink,
            opacity: loop ? ask.to(1, span(6.75, 0.25)) : ask,
          },
          "How long does the trip take?",
        ),
        text(
          {
            size: 24,
            weight: 900,
            anchor: "center",
            fill: t.ink,
            motion: [enter(span(3.8 + next.total * seconds, 0.2)), loop && exit(span(6.55, 0.2))],
          },
          "A cache hit saves " + (first.total - next.total) + " ms!",
        ),
      ],
    ),
  ]);
};
export default scene(
  {
    title: "Where did the time go?",
    desc: "Two sample requests share a time scale. Change the phase durations in the source and the segments, animation and totals update together.",
    size: [600, 450],
    duration: 7,
    still: 5.6,
    fonts: { sans: round },
    theme: t,
  },
  () => timing(true),
);
