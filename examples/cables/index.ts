import { createRequire } from "node:module";
import { geoNaturalEarth1, project } from "@svjeez/geo";
import type { LonLat, MapOptions, Topology } from "@svjeez/geo";
import { icon } from "@svjeez/icons";
import type { IconData } from "@svjeez/icons";
import { deviceGamepad2, photo, video } from "@svjeez/icons/tabler";
import {
  circle,
  ease,
  enter,
  exit,
  group,
  length,
  mix,
  path,
  random,
  rect,
  reversed,
  ride,
  scene,
  shape,
  span,
  text,
  timeline,
  track,
} from "svjeez";
import type { Child, Geometry, Span, Vec } from "svjeez";
import { pattern } from "svjeez/fx";
import { geist } from "../fonts/faces";
import { required } from "../required.ts";
import { mono, theme } from "../theme";
import { CABLES, STATIONS } from "./network";
import type { City } from "./network";

// oxlint-disable-next-line typescript/no-unsafe-assignment -- world-atlas ships this TopoJSON asset without TypeScript declarations.
const world: Topology = createRequire(import.meta.url)("world-atlas/countries-110m.json");

const W = 960;
const H = 540;
const MARGIN = 48;
const MAP: Vec = [MARGIN, 136];

/** The stages overlap by 0.3s: a trip's readout comes in as the last one goes, just before it departs. */
const t = timeline({ lay: 3.6, call: 4.7, photo: 4.7, game: 4.9, clear: 1.3 }, { gap: -0.3 });

const frame = {
  size: [W - 2 * MARGIN, H - MARGIN - MAP[1]],
  fit: "sphere",
  // Left alone, d3 lets a line stray 0.7px from its great circle, and across an ocean that shows.
  projection: geoNaturalEarth1().rotate([-10, 0]).precision(0.1),
  filter: (feature) => feature.properties?.name !== "Antarctica",
} satisfies MapOptions;

const map = project(world, frame);

/** The same map drawn finer, for the cables: what is fine for a coast leaves corners in a long curve. */
const sea = project(world, { ...frame, tolerance: 0.2 });

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Along the great circles through `places`, on a sphere of the Earth's mean radius. */
const kilometres = (places: ReadonlyArray<LonLat>): number =>
  places.slice(1).reduce((km, [lon, lat], i) => {
    const [lon0, lat0] = required(places[i]);
    const [a, b, turn] = [radians(lat0), radians(lat), radians(lon - lon0)];
    const cosine = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(turn);

    return km + 6371 * Math.acos(cosine);
  }, 0);

/** Light in glass covers about 204,000 km a second. */
const KM_PER_MS = 204;

const HUES = [theme.blue, theme.orange, theme.magenta, theme.cyan, theme.red];

const cables = CABLES.map(({ name, route }, i) => {
  const places = route.map((stop) => (typeof stop === "string" ? STATIONS[stop].at : stop));
  const line = sea.shape({ type: "LineString", coordinates: places.map((at) => [...at]) });

  return {
    name,
    start: route[0],
    color: required(HUES[i % HUES.length]),
    km: kilometres(places),
    px: length(line),
    /** One, or two for a cable that crosses the edge of the map. */
    pieces: path()
      .add(line)
      .contours.map((contour): Geometry => ({
        kind: "path",
        contours: [contour],
        rule: "nonzero",
      })),
  };
});

/** The pieces of a line, each with its share of `when`, so a run along them keeps its speed across the map's edge. */
const legs = (pieces: ReadonlyArray<Geometry>, when: Span) =>
  when.pace(pieces.map(length)).map((each, i) => ({ piece: required(pieces[i]), when: each }));

/** A packet is two dashes sliding along a cable, a bright head on a long tail, in a gap longer than any cable. */
const HEAD = 5;
const TAIL = 56;
const GAP = 999;
/** Keeps a dash's round end from peeking out of the station it leaves or enters. */
const CAP = 2;
const SPEED = 140;

const traffic = span(3.2, t.game.end - 3.2);
const rand = random(11);

const packets = cables.flatMap(({ pieces, px, color }) => {
  const count = Math.max(3, Math.round(px / 180));
  const trip = px / SPEED;

  return Array.from({ length: count }, (_, k) => {
    const departs = ((k + rand() * 0.8) / count) * (traffic.duration - trip);

    return legs(pieces, traffic.at(departs, trip)).map(({ piece, when }) => {
      // Run backwards, the line starts both dashes at their front ends, so one offset moves the two.
      const geometry = reversed(piece);
      const dashOffset = track(-length(piece) - CAP).to(TAIL + CAP, when, { curve: ease.linear });
      const stroke = { cap: "round", dashOffset } as const;

      return [
        shape({
          geometry,
          stroke: { ...stroke, paint: color, width: 2.6, dash: [TAIL, GAP] },
          opacity: 0.75,
        }),
        shape({
          geometry,
          stroke: { ...stroke, paint: theme.text, width: 2.8, dash: [HEAD, GAP] },
        }),
      ];
    });
  });
});

/** Where a name goes from its dot. */
const LABEL = {
  left: { at: [-8, 3], anchor: "baseline-right" },
  above: { at: [0, -12], anchor: "baseline" },
  below: { at: [0, 16], anchor: "baseline" },
  "above-left": { at: [-6, -10], anchor: "baseline-right" },
  "above-right": { at: [6, -10], anchor: "baseline-left" },
  "below-left": { at: [-6, 17], anchor: "baseline-right" },
} as const;

interface TripProps {
  readonly stage: Span;
  readonly what: string;
  readonly picture: IconData;
  readonly cable: string;
  readonly from: City;
  readonly to: City;
}

/** Something sent along a cable, and a readout of the hop and how long light takes to make it. */
const trip = ({ stage, what, picture, cable, from, to }: TripProps): Child => {
  const { start, color, km, pieces } = required(cables.find(({ name }) => name === cable));
  const way = start === from ? pieces : pieces.map(reversed).reverse();
  const travel = stage.at(0.3, 2.8);
  const right = 348;

  return [
    group({ at: MAP }, [
      legs(way, travel).map(({ piece, when }) => {
        const progress = track(0).to(1, when, { curve: ease.linear });

        return [
          shape({
            geometry: piece,
            stroke: { paint: color, width: 2.4, cap: "round", join: "round" },
            draw: progress,
            opacity: track(1).to(0, span(when.end + 0.15, 0.6)),
          }),
          group(
            {
              motion: ride(piece, progress),
              opacity: track(0).set(1, span(when.start)).set(0, span(when.end)),
            },
            [
              shape({
                geometry: circle(11),
                fill: color,
                opacity: track(0.55).to(0, span(0, 0.5)).loop(0.5),
                scale: track(1).to(2.1, span(0, 0.5)).loop(0.5),
              }),
              shape({ geometry: circle(11), fill: color }),
              icon({
                icon: picture,
                size: 14,
                at: [-7, -7],
                color: theme.background,
                stroke: { width: 2.2 },
              }),
            ],
          ),
        ];
      }),
      shape({
        geometry: circle(6),
        at: map.point(STATIONS[to].at),
        stroke: { paint: color, width: 2 },
        opacity: track(0).set(1, span(travel.end)).to(0, span(travel.end, 0.9)),
        scale: track(1).to(4, span(travel.end, 0.9)),
      }),
    ]),
    group(
      {
        at: [W - MARGIN - right, MARGIN],
        motion: [enter(stage.at(0, 0.5), { from: { offset: [-6, 0] } }), exit(stage.at(-0.4))],
      },
      [
        shape({ geometry: rect(2, 64), fill: color }),
        icon({ icon: picture, size: 14, at: [16, 1], color }),
        text({ font: "mono", size: 12, at: [37, 12], fill: color }, what),
        text({ weight: 600, size: 18, at: [16, 44], fill: theme.text }, `${from} → ${to}`),
        text(
          { font: "mono", size: 12, at: [16, 62], fill: theme.muted },
          `${cable} · ${(Math.round(km / 100) * 100).toLocaleString("en-US")} km`,
        ),
        text(
          {
            weight: 600,
            size: 44,
            at: [right - geist.face(600).measure(" ms", 16), 46],
            anchor: "baseline-right",
            fill: theme.text,
          },
          `${Math.round(km / KM_PER_MS)}`,
        ),
        text(
          { weight: 600, size: 16, at: [right, 46], anchor: "baseline-right", fill: theme.muted },
          "ms",
        ),
        text(
          { font: "mono", size: 12, at: [right, 62], anchor: "baseline-right", fill: theme.muted },
          "One-way light travel",
        ),
      ],
    ),
  ];
};

export default scene(
  {
    fonts: { sans: geist, mono },
    size: [W, H],
    timeline: t,
    title: "Undersea internet cables",
    desc: "A world map draws 15 submarine cables. Packets stream along them, and three journeys show the one-way light travel time: a video call from New York to Bude, a photo from Singapore to Marseille, and a game move from Tokyo to Oregon.",
    theme,
    still: t.photo.at(1.7),
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: theme.background }),
    group({ at: MAP }, [
      shape({ geometry: map.sphere, fill: theme.background, stroke: { paint: theme.raised } }),
      shape({ geometry: map.graticule(20), stroke: { paint: theme.raised }, opacity: 0.35 }),
      shape({
        geometry: map.land,
        fill: [
          mix(theme.surface, theme.blue, 0.1),
          pattern({
            size: [5.5, 5.5],
            tile: shape({ geometry: circle(0.7), at: [2.75, 2.75], fill: theme.raised }),
          }),
        ],
      }),
    ]),
    group({ motion: exit(t.clear.at(0.3, 0.8), { curve: ease.inOut }) }, [
      group({ motion: enter(span(0.4, 0.5), { from: { offset: [0, 8] } }) }, [
        text(
          { weight: 600, size: 30, at: [MARGIN, 76], fill: theme.text },
          "Undersea internet cables",
        ),
        text(
          { size: 15, at: [MARGIN, 102], fill: theme.muted },
          `${CABLES.length} of the 500+ cables in service, about ${Math.round(cables.reduce((sum, { km }) => sum + km, 0) / 1000)},000 km in total.`,
        ),
      ]),
      group({ at: MAP }, [
        cables.map(({ pieces, color }, i) =>
          legs(pieces, span(0.3 + i * 0.12, 1.4)).map(({ piece, when }) => {
            const draw = track(0).to(1, when, { curve: ease.linear });
            const stroke = { paint: color, cap: "round", join: "round" } as const;

            return [
              shape({ geometry: piece, stroke: { ...stroke, width: 6 }, opacity: 0.14, draw }),
              shape({ geometry: piece, stroke: { ...stroke, width: 1.6 }, opacity: 0.9, draw }),
            ];
          }),
        ),
        packets,
        Object.entries(STATIONS).map(([name, { at, label }], i) =>
          group(
            {
              at: map.point(at),
              origin: "at",
              motion: enter(span(1.2 + i * 0.04, 0.45), {
                from: { scale: 0, opacity: 1 },
                curve: ease.pop,
              }),
            },
            [
              shape({
                geometry: circle(3.6),
                fill: theme.background,
                stroke: { paint: theme.text },
              }),
              shape({ geometry: circle(1.3), fill: theme.text }),
              label &&
                text(
                  {
                    ...LABEL[label],
                    size: 12,
                    fill: theme.text,
                    stroke: { paint: theme.background, width: 3, join: "round", under: true },
                  },
                  name,
                ),
            ],
          ),
        ),
      ]),
    ]),
    trip({
      stage: t.call,
      what: "Video call",
      picture: video,
      cable: "Grace Hopper",
      from: "New York",
      to: "Bude",
    }),
    trip({
      stage: t.photo,
      what: "Photo",
      picture: photo,
      cable: "SEA-ME-WE 4",
      from: "Singapore",
      to: "Marseille",
    }),
    trip({
      stage: t.game,
      what: "Game move",
      picture: deviceGamepad2,
      cable: "JUPITER",
      from: "Tokyo",
      to: "Oregon",
    }),
  ],
);
