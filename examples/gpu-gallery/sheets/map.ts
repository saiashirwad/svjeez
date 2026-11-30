import {
  circle,
  ease,
  group,
  line,
  merge,
  moved,
  path,
  polygon,
  rect,
  scene,
  shape,
  text,
  track,
} from "svjeez";
import { span } from "svjeez";
import type { Anim, Scene, SceneElement, Seconds, Vec } from "svjeez";
import { geist, mono } from "../../fonts/faces";

const SIZE = 1400;
const DURATION = 10;
const PAPER = "#f1ece0";
const INK = "#23272f";
const STEP = 58;

const seeded = (seed: number) => {
  let state = seed;

  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};
const rand = seeded(7);

const lines = [
  {
    name: "Red",
    color: "#e63946",
    points: [
      [120, 240],
      [400, 240],
      [560, 400],
      [560, 520],
      [560, 860],
      [700, 1000],
      [1000, 1000],
      [1250, 1250],
    ],
  },
  {
    name: "Blue",
    color: "#1d6fd8",
    points: [
      [100, 760],
      [240, 760],
      [480, 520],
      [560, 520],
      [900, 520],
      [900, 700],
      [1100, 900],
      [1300, 900],
    ],
  },
  {
    name: "Green",
    color: "#2a9d5c",
    points: [
      [200, 1280],
      [500, 1280],
      [700, 1080],
      [700, 1000],
      [700, 900],
      [900, 700],
      [1200, 700],
      [1340, 560],
    ],
  },
  {
    name: "Yellow",
    color: "#f2a900",
    points: [
      [200, 880],
      [360, 720],
      [560, 520],
      [760, 320],
      [1000, 320],
      [1250, 70],
    ],
  },
] as const satisfies ReadonlyArray<{ name: string; color: string; points: ReadonlyArray<Vec> }>;

type Side = "t" | "b" | "l" | "r" | "ul" | "dr";
const placements = {
  t: { dx: 0, dy: -16, anchor: "baseline" },
  b: { dx: 0, dy: 27, anchor: "baseline" },
  l: { dx: -16, dy: 5, anchor: "baseline-right" },
  r: { dx: 16, dy: 5, anchor: "baseline-left" },
  ul: { dx: -15, dy: -15, anchor: "baseline-right" },
  dr: { dx: 17, dy: 24, anchor: "baseline-left" },
} as const;

// Stations per line: name, position, the side its label sits on.
const stations: ReadonlyArray<readonly [string, Vec, Side, ReadonlyArray<number>]> = [
  ["Linden", [120, 240], "t", [0]],
  ["Marlow Sq", [400, 240], "t", [0]],
  ["Ashby", [560, 400], "r", [0]],
  ["Orchard", [560, 700], "r", [0]],
  ["Tanner Rd", [560, 860], "r", [0]],
  ["Eastgate", [1000, 1000], "t", [0]],
  ["Dunmore", [1250, 1250], "l", [0]],
  ["Westfield", [100, 760], "t", [1]],
  ["Cobb Lane", [240, 760], "b", [1]],
  ["Pier 9", [480, 520], "t", [1]],
  ["Quay St", [730, 520], "t", [1]],
  ["Foundry", [900, 520], "r", [1]],
  ["Stonebridge", [1100, 900], "b", [1]],
  ["Ferry Terminal", [1300, 900], "ul", [1]],
  ["Rowan", [200, 880], "b", [3]],
  ["Elm Park", [360, 720], "dr", [3]],
  ["Mill Row", [760, 320], "t", [3]],
  ["Gantry", [1000, 320], "t", [3]],
  ["North Pier", [1250, 70], "l", [3]],
  ["Saltmarsh", [200, 1280], "t", [2]],
  ["Wren Hill", [500, 1280], "b", [2]],
  ["Kiln", [700, 1080], "r", [2]],
  ["Dyer St", [700, 900], "l", [2]],
  ["Lockhart", [1200, 700], "b", [2]],
  ["Greyfriars", [1340, 560], "l", [2]],
];
const hubs: ReadonlyArray<readonly [string, Vec, Side]> = [
  ["Central", [560, 520], "dr"],
  ["Market", [900, 700], "ul"],
  ["Harbour", [700, 1000], "dr"],
];

// A vehicle's keyframes: out along the route in half the loop and back along it in the other half.
const shuttle = (points: ReadonlyArray<Vec>): Array<[number, Vec]> => {
  const legs = points.slice(1).map((p, i) => {
    const [x, y] = points[i] ?? p;

    return Math.hypot(p[0] - x, p[1] - y);
  });
  const total = legs.reduce((sum, leg) => sum + leg, 0);
  let travelled = 0;
  const out: Array<[number, Vec]> = [[0, points[0] ?? [0, 0]]];

  for (const [i, leg] of legs.entries()) {
    travelled += leg;
    out.push([(travelled / total) * (DURATION / 2), points[i + 1] ?? [0, 0]]);
  }

  return [
    ...out,
    ...[...out]
      .reverse()
      .slice(1)
      .map(([t, p]): [number, Vec] => [DURATION - t, p]),
  ];
};

const columns = Array.from({ length: 25 }, (_, i) => 30 + i * STEP);
const arterial = (n: number) => n % 4 === 0;
const blocks = merge(
  ...columns.slice(0, -1).flatMap((x) =>
    columns.slice(0, -1).map((y) => {
      const w = 28 + rand() * 20;
      const h = 28 + rand() * 20;
      const left = x + 5 + rand() * (STEP - 10 - w);
      const top = y + 5 + rand() * (STEP - 10 - h);

      return polygon([left, top], [left + w, top], [left + w, top + h], [left, top + h]);
    }),
  ),
);

const streetNames: ReadonlyArray<readonly [string, number, number, boolean]> = [
  ["ELM AVENUE", 378, 262, false],
  ["CANAL STREET", 840, 262, false],
  ["KING STREET", 1074, 494, false],
  ["BAKER ROW", 190, 726, false],
  ["DOCK ROAD", 1190, 958, false],
  ["PORT AVENUE", 840, 1190, false],
  ["QUEEN STREET", 262, 380, true],
  ["MILLER LANE", 494, 900, true],
  ["CHURCH STREET", 958, 120, true],
  ["BRIDGE ROAD", 1190, 440, true],
];

/** What the map shows besides its city. */
export interface Pick {
  /** The station under the pointer. */
  readonly hover?: string | undefined;
  /** The station clicked: its lines stay lit, the others dim, and a card names it. */
  readonly station?: string | undefined;
  /** The last change of station, which animates from `from` at scene time `at`; undefined once it has settled. */
  readonly change?: { readonly from: string | undefined; readonly at: Seconds } | undefined;
}

const SETTLE = 0.7;
/** Every station with the lines that stop there: a hub stops every line through its point. */
const STOPS: ReadonlyMap<string, { readonly at: Vec; readonly lines: ReadonlyArray<number> }> =
  new Map([
    ...stations.map(([name, at, , served]) => [name, { at, lines: served }] as const),
    ...hubs.map(
      ([name, at]) =>
        [
          name,
          {
            at,
            lines: lines.flatMap((l, i) =>
              l.points.some(([x, y]) => x === at[0] && y === at[1]) ? [i] : [],
            ),
          },
        ] as const,
    ),
  ]);

const vehicles = [
  { line: 1, points: lines[1].points, color: lines[1].color },
  { line: 0, points: lines[0].points, color: lines[0].color },
  { line: 2, points: lines[2].points, color: lines[2].color },
] as const;

/**
 * The map in `state`. A change of station animates on the scene's own timeline, as the departures board's selection
 * does: each value that changes holds its new value, jumps back at the change and eases to the new one.
 */
export default (state: Pick): Scene => {
  const at = state.change && Math.min(state.change.at, DURATION - SETTLE);
  const eased = (from: number, to: number): Anim<number> =>
    at === undefined || from === to
      ? to
      : track(to).set(from, span(at, 0)).to(to, span(at, SETTLE), { curve: ease.out });
  const was = state.change ? state.change.from : state.station;
  /** 1 for a line lit with `station` picked (every line with none), 0.15 for one dimmed. */
  const lit = (station: string | undefined, line: number) =>
    station === undefined || STOPS.get(station)?.lines.includes(line) ? 1 : 0.15;
  const lineOpacity = (line: number) => eased(lit(was, line), lit(state.station, line));
  const stopOpacity = (served: ReadonlyArray<number>) =>
    eased(
      Math.max(...served.map((line) => lit(was, line))),
      Math.max(...served.map((line) => lit(state.station, line))),
    );
  const picked = state.station === undefined ? undefined : STOPS.get(state.station);

  return scene(
    {
      size: [SIZE, SIZE],
      duration: DURATION,
      title: "Transit map",
      desc: "A city street map with four colored transit lines, labelled stations and vehicles shuttling along three routes. Clicking a station lights its lines and names it.",
      loop: true,
    },
    () =>
      group([
        shape({ geometry: rect(SIZE, SIZE), fill: PAPER }),
        shape({ geometry: blocks, fill: "#e6dfcf" }),

        // Streets: a fine grid with a wider arterial every fourth line.
        shape({
          geometry: merge(
            ...columns.flatMap((c, i) =>
              arterial(i) ? [] : [line([c, 0], [c, SIZE]), line([0, c], [SIZE, c])],
            ),
          ),
          stroke: { paint: "#ffffff", width: 2.4 },
        }),
        shape({
          geometry: merge(
            ...columns.flatMap((c, i) =>
              arterial(i) ? [line([c, 0], [c, SIZE]), line([0, c], [SIZE, c])] : [],
            ),
          ),
          stroke: { paint: "#d4cbb7", width: 8.5 },
        }),
        shape({
          geometry: merge(
            ...columns.flatMap((c, i) =>
              arterial(i) ? [line([c, 0], [c, SIZE]), line([0, c], [SIZE, c])] : [],
            ),
          ),
          stroke: { paint: "#fffdf7", width: 6 },
        }),
        shape({
          geometry: merge(
            line([0, 1000], [820, 80]),
            line([1400, 1100], [900, 1400]),
            line([0, 300], [380, 0]),
          ),
          stroke: { paint: "#fffdf7", width: 5 },
        }),

        // The river and two parks.
        shape({
          geometry: path()
            .moveTo([-20, 1110])
            .curveTo([260, 1010], [430, 1200], [700, 1210])
            .curveTo([960, 1220], [1100, 1090], [1420, 1200]),
          stroke: { paint: "#9fcbe8", width: 62, cap: "flat" },
        }),
        shape({
          geometry: path()
            .moveTo([-20, 1110])
            .curveTo([260, 1010], [430, 1200], [700, 1210])
            .curveTo([960, 1220], [1100, 1090], [1420, 1200]),
          stroke: { paint: "#bfe0f4", width: 56, cap: "flat" },
        }),
        shape({
          geometry: polygon([60, 380], [260, 330], [330, 460], [120, 520]),
          fill: "#cfe6c1",
          stroke: { paint: "#b5d6a5", width: 1.5 },
        }),
        shape({
          geometry: polygon([1120, 380], [1290, 340], [1300, 480], [1130, 500]),
          fill: "#cfe6c1",
          stroke: { paint: "#b5d6a5", width: 1.5 },
        }),
        shape({
          geometry: merge(
            ...Array.from({ length: 60 }, (_, i) =>
              moved(
                circle(2.4 + rand() * 1.8),
                i < 30
                  ? [100 + rand() * 180, 365 + rand() * 120]
                  : [1145 + rand() * 135, 375 + rand() * 110],
              ),
            ),
          ),
          fill: "#a9cf98",
        }),

        // Street names, set on a paper-colored gap in the street.
        ...streetNames.map(([name, x, y, vertical]) =>
          group({ offset: [x, y], rotate: vertical ? -90 : 0 }, [
            shape({
              geometry: rect(name.length * 5.4 + 10, 11, { anchor: "center" }),
              fill: "#fffdf7",
            }),
            text({ font: geist, size: 8.5, at: [0, 0], anchor: "center", fill: "#7b7466" }, name),
          ]),
        ),

        // Transit lines on a white casing so parallel runs stay apart.
        // Dimmed lines go first, so the lit ones' casings cross over them.
        ...lines
          .map((l, i) => ({ l, i }))
          .toSorted((a, b) => lit(state.station, a.i) - lit(state.station, b.i))
          .map(({ l, i }) =>
            group({ opacity: lineOpacity(i) }, [
              shape({
                geometry: line(l.points),
                stroke: { paint: "#fffdf7", width: 17, cap: "round", join: "round" },
              }),
              shape({
                geometry: line(l.points),
                stroke: { paint: l.color, width: 10, cap: "round", join: "round" },
              }),
            ]),
          ),

        // Each stop is a keyed group with a wider invisible disc, so a pointer finds it from a little way off.
        ...[
          ...stations.map(([name, at, side, served]) => ({ name, at, side, served, hub: false })),
          ...hubs.map(([name, at, side]) => ({
            name,
            at,
            side,
            served: STOPS.get(name)?.lines ?? [],
            hub: true,
          })),
        ].map(({ name, at, side, served, hub }): SceneElement =>
          group({ key: `station-${name}`, opacity: stopOpacity(served) }, [
            shape({ geometry: circle(22), offset: at, fill: "#ffffff00" }),
            ...(state.hover === name && state.station !== name
              ? [
                  shape({
                    geometry: circle(hub ? 19 : 14),
                    offset: at,
                    stroke: { paint: INK, width: 2 },
                  }),
                ]
              : []),
            shape({
              geometry: circle(hub ? 11 : 6.2),
              offset: at,
              fill: "#ffffff",
              stroke: hub
                ? { paint: INK, width: 3.6 }
                : { paint: lines[served[0] ?? 0]?.color ?? INK, width: 3.2 },
            }),
            text(
              {
                font: geist,
                size: hub ? 15 : 13,
                at: [at[0] + placements[side].dx, at[1] + placements[side].dy],
                anchor: placements[side].anchor,
                fill: INK,
              },
              name,
            ),
          ]),
        ),

        // Vehicles shuttle along three of the lines.
        ...vehicles.map((v) =>
          group(
            {
              opacity: lineOpacity(v.line),
              offset: track.keyframes(
                shuttle(v.points).map(
                  ([t, p]) => [t, p, ease.linear] as [number, Vec, typeof ease.linear],
                ),
              ),
            },
            [
              shape({ geometry: circle(15), fill: v.color, opacity: 0.28 }),
              shape({
                geometry: circle(8.5),
                fill: "#ffffff",
                stroke: { paint: v.color, width: 4 },
              }),
            ],
          ),
        ),

        // The picked station: a ring pulsing out of it and a card naming it and its lines.
        ...(picked === undefined || state.station === undefined
          ? []
          : [
              group({ offset: picked.at }, [
                shape({
                  geometry: circle(12),
                  stroke: { paint: INK, width: 2.5 },
                  scale: track<Vec>([1, 1])
                    .to([2.6, 2.6], span(0, 1.6), { curve: ease.out })
                    .loop(2),
                  opacity: track(0.7).to(0, span(0, 1.6), { curve: ease.out }).loop(2),
                }),
                group(
                  {
                    key: "card",
                    offset: [picked.at[0] > SIZE - 340 ? -330 : 30, picked.at[1] < 140 ? 30 : -110],
                    opacity: eased(was === state.station ? 1 : 0, 1),
                  },
                  [
                    shape({
                      geometry: rect(300, 80, { radius: 8 }),
                      fill: "#fffdf7",
                      stroke: { paint: INK, width: 2 },
                    }),
                    text(
                      {
                        font: geist,
                        size: 26,
                        weight: 600,
                        at: [18, 36],
                        anchor: "baseline-left",
                        fill: INK,
                      },
                      state.station,
                    ),
                    ...picked.lines.flatMap((index, k) => [
                      shape({
                        geometry: line([18 + k * 92, 58], [40 + k * 92, 58]),
                        stroke: { paint: lines[index]?.color ?? INK, width: 8, cap: "round" },
                      }),
                      text(
                        {
                          font: geist,
                          size: 13,
                          at: [48 + k * 92, 63],
                          anchor: "baseline-left",
                          fill: INK,
                        },
                        lines[index]?.name ?? "",
                      ),
                    ]),
                  ],
                ),
              ]),
            ]),

        // Title, legend and scale.
        text(
          { font: geist, size: 34, weight: 600, at: [40, 70], anchor: "baseline-left", fill: INK },
          "METRO NORTH",
        ),
        text(
          { font: mono, size: 11, at: [42, 92], anchor: "baseline-left", fill: "#7b7466" },
          "RAPID TRANSIT AND STREET MAP  /  EDITION 14",
        ),
        shape({
          geometry: rect(300, 78, { radius: 6 }),
          at: [40, 1300],
          fill: "#fffdf7",
          stroke: { paint: "#d4cbb7", width: 1.2 },
        }),
        ...lines.flatMap((l, i) => [
          shape({
            geometry: line(
              [56 + (i % 2) * 140, 1324 + Math.floor(i / 2) * 26],
              [86 + (i % 2) * 140, 1324 + Math.floor(i / 2) * 26],
            ),
            stroke: { paint: l.color, width: 9, cap: "round" },
          }),
          text(
            {
              font: geist,
              size: 13,
              at: [98 + (i % 2) * 140, 1329 + Math.floor(i / 2) * 26],
              anchor: "baseline-left",
              fill: INK,
            },
            l.name + " line",
          ),
        ]),
        shape({
          geometry: merge(
            line([1160, 1362], [1340, 1362]),
            line([1160, 1356], [1160, 1368]),
            line([1250, 1358], [1250, 1366]),
            line([1340, 1356], [1340, 1368]),
          ),
          stroke: { paint: INK, width: 1.5 },
        }),
        text(
          { font: mono, size: 10, at: [1250, 1346], anchor: "baseline", fill: INK },
          "0        250 m",
        ),
        text(
          { font: mono, size: 7, at: [1340, 1388], anchor: "baseline-right", fill: "#7b7466" },
          "Map data illustrative. Routes, stations and street names are fictional.",
        ),
      ]),
  );
};
