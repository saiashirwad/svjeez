import { ease, enter, exit, group, mix, rect, scene, shape, span, text, track } from "svjeez";
import type { Vec } from "svjeez";
import { geist } from "../fonts/faces.ts";
import { theme as t } from "../colors.ts";

// Most recently used first. Derive each file's motion from the cache snapshots.
const initial = ["tiles", "map", "logo"];
const read = "map";
const write = "pin";
const touched = [read, ...initial.filter((key) => key !== read)];
const stored = [write, ...touched.slice(0, -1)];
const lift = span(1, 0.4),
  move = span(1.4, 0.62),
  drop = span(2.02, 0.4);
const evict = span(3.8, 0.55),
  insert = span(4.4, 0.65);
const slot = (i: number, y = 224): Vec => [128 + 172 * i, y];
const slide = { curve: ease.inOut };

export const files = group([
  text({ at: [36, 55], anchor: "left", size: 26, weight: 600, fill: t.text }, "Three cache slots"),
  ...initial.map((_, i) =>
    shape({
      geometry: rect(152, 94, { radius: 14 }),
      at: slot(i),
      anchor: "center",
      fill: t.surface,
    }),
  ),
  group(
    { motion: [enter(span(0, 0.25)), exit(span(6.65, 0.35))] },
    [...initial, write].map((key, i) => {
      const a = initial.indexOf(key),
        b = touched.indexOf(key),
        c = stored.indexOf(key);
      const color = [t.blue, t.magenta, t.orange, t.green][i] ?? t.blue;
      let at = track<Vec>(slot(a));
      if (key === read) {
        at = at
          .to(slot(a, 119), lift, slide)
          .to(slot(b, 119), move, slide)
          .to(slot(b), drop, slide);
      } else if (a !== b) {
        at = at.to(slot(b), move, slide);
      }
      if (c === -1) {
        at = at.to(slot(b, 128), evict, slide);
      } else if (a === -1) {
        at = track<Vec>(slot(c, 119)).to(slot(c), insert, slide);
      } else {
        at = at.to(slot(c), insert, slide);
      }
      return group({ at, motion: c === -1 ? exit(evict) : a === -1 ? enter(insert) : undefined }, [
        shape({
          geometry: rect(148, 90, { radius: 13 }),
          anchor: "center",
          fill: mix(t.background, color, 0.16),
          stroke: { paint: color, width: 2 },
        }),
        text({ size: 23, weight: 600, anchor: "center", fill: t.text }, key + ".svg"),
      ]);
    }),
  ),
  text({ at: [53, 304], anchor: "left", size: 17, fill: t.text }, "Most recent"),
  text({ at: [547, 304], anchor: "right", size: 17, fill: t.text }, "Oldest"),
  (
    [
      [0, 3.35, "Read map.svg", "Move it to the front."],
      [3.55, 7, "Add pin.svg", "Evict logo.svg to make room."],
    ] as const
  ).map(([start, end, action, note]) =>
    group({ motion: [enter(span(start, 0.2)), exit(span(end - 0.2, 0.2))] }, [
      text({ at: [36, 365], anchor: "left", size: 24, weight: 600, fill: t.text }, action),
      text({ at: [36, 398], anchor: "left", size: 20, fill: t.text }, note),
    ]),
  ),
]);
export default scene(
  {
    title: "Which file gets evicted?",
    desc: "A three-slot cache drops the least recently used file. Read map.svg just before pin.svg arrives and watch which file loses its spot.",
    size: [600, 450],
    duration: 7,
    still: 5.7,
    fonts: { sans: geist },
    theme: t,
  },
  (c) => [shape({ geometry: c.rect, fill: t.background }), files],
);
