import {
  ease,
  enter,
  exit,
  group,
  ellipse,
  path,
  rect,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { meadow, narrator, round, t } from "../meadow.ts";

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
const slot = (i: number, y = 210): Vec => [128 + 172 * i, y];
const slide = { curve: ease.inOut };

export const files = group([
  meadow("peach", 7),
  shape({ geometry: rect(542, 22, { radius: 11 }), at: [29, 259], fill: "#A65134" }),
  shape({ geometry: rect(548, 15, { radius: 7 }), at: [26, 253], fill: "#E88C47" }),
  ...initial.map((_, i) => shape({ geometry: ellipse(70, 7), at: slot(i, 256), fill: "#C66C37" })),
  group(
    { motion: [enter(span(0, 0.25)), exit(span(6.65, 0.35))] },
    [...initial, write].map((key, i) => {
      const a = initial.indexOf(key),
        b = touched.indexOf(key),
        c = stored.indexOf(key);
      const color = (["#79D3FF", "#FFCB42", "#FF9076", "#7DE1AF"] as const)[i] ?? "#79D3FF";
      let at = track<Vec>(slot(a));
      if (key === read) {
        at = at
          .to(slot(a, 100), lift, slide)
          .to(slot(b, 100), move, slide)
          .to(slot(b), drop, slide);
      } else if (a !== b) {
        at = at.to(slot(b), move, slide);
      }
      if (c === -1) {
        at = at.to(slot(b, 100), evict, slide);
      } else if (a === -1) {
        at = track<Vec>(slot(c, 100)).to(slot(c), insert, slide);
      } else {
        at = at.to(slot(c), insert, slide);
      }
      return group({ at, motion: c === -1 ? exit(evict) : a === -1 ? enter(insert) : undefined }, [
        shape({
          geometry: path.parse(
            "M-70 32V-45Q-70 -57 -58 -57H-21L-7 -43H55Q70 -43 70 -29V32Q70 46 55 46H-55Q-70 46 -70 32Z",
          ),
          fill: color,
          stroke: { paint: "#493340", width: 3.5, join: "round" },
        }),
        shape({ geometry: rect(118, 32, { radius: 6 }), at: [-59, -35], fill: "#FFF9E5" }),
        shape({
          geometry: rect(140, 74, { radius: 13 }),
          at: [-70, -28],
          fill: color,
          stroke: { paint: "#493340", width: 3.5 },
        }),
        [-22, 22].map((x) => shape({ geometry: ellipse(4.7, 6.3), at: [x, -6], fill: "#352537" })),
        [-35, 35].map((x) => shape({ geometry: ellipse(7, 4), at: [x, 1], fill: "#FF725A" })),
        shape({
          geometry: path.parse(c === -1 ? "M-7 1Q0 -7 7 1" : "M-7 -4Q0 5 7 -4"),
          stroke: { paint: "#352537", width: 3.6, cap: "round" },
        }),
        text(
          { at: [0, 24], size: 22, weight: 900, anchor: "center", fill: "#292038" },
          key + ".svg",
        ),
      ]);
    }),
  ),
  text({ at: [50, 297], anchor: "left", size: 22, weight: 900, fill: t.ink }, "Most recent"),
  text({ at: [550, 297], anchor: "right", size: 22, weight: 900, fill: t.ink }, "Oldest"),
  narrator(
    [1.1, 4.45],
    [
      text(
        {
          size: 23,
          weight: 900,
          anchor: "center",
          fill: t.ink,
          opacity: track(1).to(0, span(3.35, 0.2)).to(1, span(6.75, 0.25)),
        },
        "Move map.svg to the front!",
      ),
      text(
        {
          size: 23,
          weight: 900,
          anchor: "center",
          fill: t.ink,
          motion: [enter(span(3.55, 0.2)), exit(span(6.55, 0.2))],
        },
        "Bye, logo.svg! Hello, pin.svg.",
      ),
    ],
  ),
]);
export default scene(
  {
    title: "Which file gets evicted?",
    desc: "A three-slot cache drops the least recently used file. Read map.svg just before pin.svg arrives and watch which file loses its spot.",
    size: [600, 450],
    duration: 7,
    still: 5.7,
    fonts: { sans: round },
    theme: t,
  },
  () => files,
);
