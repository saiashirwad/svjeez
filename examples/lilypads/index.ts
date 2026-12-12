import {
  around,
  circle,
  ease,
  ellipse,
  group,
  line,
  linear,
  moved,
  path,
  rect,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { round, t } from "../meadow.ts";
import { required } from "../required.ts";

const pads: Array<Vec> = [
  [73, 245],
  [164, 142],
  [180, 320],
  [281, 228],
  [299, 346],
  [354, 101],
  [413, 282],
  [518, 212],
];
const bridges = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 3],
  [2, 4],
  [3, 5],
  [4, 6],
  [5, 7],
  [6, 7],
  [3, 7],
] as const;
const goal = pads.length - 1;
// Breadth-first search records the first way we reach each pad.
const queue = [0],
  distance = [0],
  parent: Array<number> = [];
for (const here of queue) {
  for (const [a, b] of bridges) {
    if (here !== a && here !== b) {
      continue;
    }
    const next = here === a ? b : a;
    if (distance[next] !== undefined) {
      continue;
    }
    parent[next] = here;
    distance[next] = required(distance[here]) + 1;
    queue.push(next);
  }
}
const route = [goal];
while (route[0] !== 0) {
  route.unshift(required(parent[required(route[0])]));
}
const hops = route.length - 1;
const launch = hops + 0.65,
  duration = launch + hops * 0.85 + 2;
const water = "#145C6A",
  ink = "#193D43",
  cream = "#FFF3C0",
  mint = "#9BEBBA",
  gold = "#FFCA46";
let jump = track<Vec>(required(pads[0]));
for (const [i, node] of route.entries()) {
  if (!i) {
    continue;
  }
  const [x, y] = required(pads[node]),
    [u, v] = required(pads[required(route[i - 1])]);
  const start = launch + (i - 1) * 0.85;
  jump = jump
    .to([(x + u) / 2, (y + v) / 2 - 75], span(start, 0.34), { curve: ease.out })
    .to([x, y], span(start + 0.34, 0.34), { curve: ease.in });
}
const label = { size: 35, weight: 900, anchor: "center", fill: cream } as const;
const pad = path.parse("M-35 -6A36 25 0 1 1 -35 6L-10 0Z");
export default scene(
  {
    title: "The fewest hops home",
    desc: `Each number shows how many hops it takes to reach that lily pad. Breadth-first search finds the gold route in ${hops} hops.`,
    size: [600, 450],
    duration,
    still: launch + 1.62,
    theme: t,
    fonts: { sans: round },
  },
  () => [
    shape({
      geometry: rect(600, 450),
      fill: linear({ from: [0, 0], to: [0, 450], stops: ["#193C5B", water] }),
    }),
    Array.from({ length: 30 }, (_, i) =>
      shape({
        geometry: ellipse(6 + (i % 5) * 3, 2),
        fill: "#81DFD5",
        opacity: 0.22,
        at: [(i * 137) % 600, 85 + ((i * i * 13) % 300)],
      }),
    ),
    text({ ...label, at: [300, 48] }, "How many hops home?"),
    group(
      {
        motion: {
          opacity: track(0)
            .to(1, span(0, 0.35))
            .to(0, span(duration - 0.55, 0.45)),
        },
      },
      [
        bridges.map(([a, b]) =>
          shape({
            geometry: line(required(pads[a]), required(pads[b])),
            stroke: { paint: "#81DCD7", width: 4, dash: [5, 10], cap: "round" },
          }),
        ),
        route.slice(1).map((node, i) =>
          shape({
            geometry: line(required(pads[required(route[i])]), required(pads[node])),
            stroke: { paint: gold, width: 8 },
            draw: track(0).to(1, span(launch + i * 0.85, 0.65)),
          }),
        ),
        pads.map((at, i) => {
          const step = required(distance[i]),
            start = step - 0.55;
          const stop = route.indexOf(i);
          let number = track(i === 0 ? 0 : 1);
          if (stop > 0) {
            number = number.to(0, span(launch + (stop - 1) * 0.85 + 0.38, 0.14));
          }
          if (stop >= 0 && stop < hops) {
            number = number.to(1, span(launch + stop * 0.85 + 0.16, 0.14));
          }
          return group({ at }, [
            shape({
              geometry: ellipse(44, 31),
              stroke: { paint: "#79D8C6", width: 2 },
              opacity: 0.42,
            }),
            shape({ geometry: pad, fill: "#378A86" }),
            group(
              {
                motion: i
                  ? {
                      opacity: track(0).to(1, span(start, 0.28)),
                      scale: track(0.78).to(1, span(start, 0.48), { curve: ease.pop }),
                    }
                  : undefined,
              },
              [
                shape({ geometry: pad, fill: i === goal ? gold : mint }),
                text({ ...label, opacity: number, fill: ink, size: 29, at: [2, 0] }, String(step)),
              ],
            ),
            i === goal &&
              group({ at: [16, -65] }, [
                shape({ geometry: around(7, moved(ellipse(9, 15), [0, 12])), fill: "#FF97B6" }),
                shape({ geometry: circle(12), fill: gold }),
              ]),
          ]);
        }),
        group({ at: jump }, [
          shape({
            geometry: ellipse(30, 17),
            at: [0, -14],
            fill: "#87DA43",
            stroke: { paint: ink, width: 3 },
          }),
          [-16, 16].map((x) =>
            group({ at: [x, -29] }, [
              shape({
                geometry: circle(12),
                fill: "#FFFFFF",
                stroke: { paint: "#8BDE53", width: 5 },
              }),
              shape({ geometry: circle(6), fill: ink, at: [2, 1] }),
              shape({ geometry: ellipse(9, 5), at: [x * 0.4, 26], fill: "#B9EF55" }),
            ]),
          ),
          shape({
            geometry: path.parse("M-8 -15Q0 -6 8 -15"),
            stroke: { paint: ink, width: 3, cap: "round" },
          }),
        ]),
      ],
    ),
    text(
      { ...label, at: [300, 412], size: 27 },
      track("Count one layer at a time.")
        .set(hops + " hops to the flower!", span(launch))
        .set("Count one layer at a time.", span(duration - 0.4)),
    ),
  ],
);
