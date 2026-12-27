import { createRequire } from "node:module";
import { project } from "@svjeez/geo";
import type { LonLat, Topology } from "@svjeez/geo";
import {
  circle,
  ease,
  enter,
  exit,
  group,
  merge,
  ride,
  scene,
  shape,
  shown,
  span,
  text,
  track,
} from "svjeez";
import { geist } from "../../../examples/fonts/faces";
import { mono, theme } from "../../../examples/theme";
import { chrome } from "./kit";

const W = 504;
const H = 340;
const D = 10;

// oxlint-disable-next-line typescript/no-unsafe-assignment -- world-atlas ships this TopoJSON asset without TypeScript declarations.
const world: Topology = createRequire(import.meta.url)("world-atlas/countries-110m.json");

const map = project(world, {
  size: [448, 216],
  // The page shows this at twice its size, where 1 cuts the capes flat. Each 0.1 finer adds about 2 KB.
  tolerance: 0.8,
  // Fiji lies on both edges of the map, so fitting it in would shrink every other country.
  filter: ({ properties }) => properties?.name !== "Antarctica" && properties?.name !== "Fiji",
});

const COLUMNS = 14;

/** The countries in each column of the map, west to east: the order they fill in. */
const columns = Array.from({ length: COLUMNS }, (_, i) =>
  map.regions.filter(({ center: [x] }) => Math.floor((x / map.size[0]) * COLUMNS) === i),
);

const LEFT = { at: [-8, 4], anchor: "baseline-right" } as const;
const BELOW = { at: [0, 16], anchor: "baseline" } as const;

const CITIES = [
  { name: "New York", at: [-74.0, 40.71], place: LEFT },
  { name: "São Paulo", at: [-46.63, -23.55], place: LEFT },
  { name: "Lagos", at: [3.38, 6.52], place: LEFT },
  { name: "Mumbai", at: [72.88, 19.08], place: BELOW },
  { name: "Singapore", at: [103.82, 1.35], place: BELOW },
  { name: "Tokyo", at: [139.69, 35.69], place: BELOW },
] as const;

const london: LonLat = [-0.13, 51.5];

const flights = CITIES.map(({ name, at, place }, i) => ({
  name,
  place,
  point: map.point(at),
  route: map.route(london, at),
  trip: span(2.2 + i * 0.4, 1.5),
}));

const label = {
  font: geist,
  weight: 600,
  size: 10,
  letterSpacing: 0.1,
  fill: theme.text,
  stroke: { paint: theme.background, width: 3, join: "round", under: true },
} as const;

export default scene(
  {
    size: [W, H],
    duration: D,
    title: "Flights from London",
    desc: "The world's countries fill in from west to east. Great-circle routes then arc out of London to New York, São Paulo, Lagos, Mumbai, Singapore and Tokyo, and each city lights up as its flight lands.",
    theme,
    still: D - 1,
  },
  () =>
    group([
      chrome([W, H], "map.ts"),
      group({ motion: exit(span(D - 0.5, 0.5)) }, [
        group({ at: [28, 62] }, [
          columns.map(
            (countries, i) =>
              countries.length > 0 &&
              shape({
                geometry: merge(...countries.map(({ geometry }) => geometry)),
                fill: theme.raised,
                stroke: { paint: theme.background, width: 0.6, join: "round" },
                motion: enter(span(0.3 + i * 0.08, 0.6)),
              }),
          ),
          flights.map(({ route, trip }) =>
            shape({
              geometry: route,
              stroke: { paint: theme.orange, width: 1.4, cap: "round" },
              draw: track(0).to(1, trip, { curve: ease.inOut }),
            }),
          ),
          flights.map(({ route, trip }) =>
            shape({
              geometry: circle(2.6),
              fill: theme.orange,
              opacity: shown(trip, { fade: 0 }),
              motion: ride(route, track(0).to(1, trip, { curve: ease.linear })),
            }),
          ),
          flights.map(({ name, place, point, trip }) =>
            group({ at: point }, [
              shape({
                geometry: circle(3),
                fill: theme.orange,
                stroke: { paint: theme.background, width: 1.5 },
                motion: enter(span(trip.end, 0.4), { from: { scale: 0 }, curve: ease.pop }),
              }),
              text({ ...label, ...place, motion: enter(span(trip.end + 0.1, 0.4)) }, name),
            ]),
          ),
          group({ at: map.point(london) }, [
            shape({
              geometry: circle(4.5),
              fill: theme.text,
              stroke: { paint: theme.background, width: 2 },
              motion: enter(span(1.7, 0.5), { from: { scale: 0 }, curve: ease.pop }),
            }),
            text(
              { ...label, at: [0, -10], anchor: "baseline", motion: enter(span(1.9, 0.4)) },
              "London",
            ),
          ]),
        ]),
        text(
          {
            font: mono,
            size: 11,
            at: [W / 2, H - 26],
            anchor: "baseline",
            fill: theme.border,
            motion: enter(span(2, 0.6), { from: { offset: [0, 6] } }),
          },
          "map.route(london, tokyo)",
        ),
      ]),
    ]),
);
