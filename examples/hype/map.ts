import { createRequire } from "node:module";
import { project } from "@svjeez/geo";
import type { GeoData, LonLat } from "@svjeez/geo";
import { download, icons } from "@svjeez/icons/tabler";
import { icon } from "@svjeez/icons";
import { circle, count, ease, group, path, shape, span, text, track } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { mono, theme } from "../theme";
import { required } from "../required";
import { C, caption } from "./kit";

export const mapDuration = 5;
const worldValue: unknown = createRequire(import.meta.url)("world-atlas/countries-110m.json");
const isGeoData = (value: unknown): value is GeoData => {
  if (typeof value !== "object" || value === null || !("type" in value)) {
    return false;
  }
  if (value.type === "Feature" || value.type === "FeatureCollection") {
    return true;
  }
  if (
    value.type !== "Topology" ||
    !("objects" in value) ||
    typeof value.objects !== "object" ||
    value.objects === null
  ) {
    return false;
  }
  return Object.values(value.objects).some(
    (object) => typeof object === "object" && object !== null && "type" in object,
  );
};
if (!isGeoData(worldValue)) {
  throw new Error("world-atlas countries data has an invalid GeoData shape.");
}
const map = project(worldValue, {
  size: [890, 480],
  tolerance: 0.7,
  filter: (feature) =>
    feature.properties?.name !== "Antarctica" && feature.properties?.name !== "Fiji",
});
const CITIES: ReadonlyArray<LonLat> = [
  [-122.42, 37.77],
  [-74, 40.71],
  [-46.63, -23.55],
  [-0.13, 51.5],
  [13.4, 52.52],
  [3.38, 6.52],
  [77.59, 12.97],
  [139.69, 35.68],
  [151.21, -33.87],
];
const LINKS = [
  [0, 1],
  [1, 3],
  [3, 4],
  [4, 7],
  [1, 2],
  [3, 5],
  [4, 6],
  [6, 7],
  [7, 8],
  [2, 5],
  [0, 3],
  [6, 8],
] as const;
const CITY_POINTS = CITIES.map((place) => map.point(place));
const routes = LINKS.map(([from, to]) => map.route(required(CITIES[from]), required(CITIES[to])));
// One short, round-capped stroke per dot keeps the whole basemap in one path.
const land = path.parse(
  map
    .dots(2.4)
    .map(({ point: [x, y] }) => `M${x.toFixed(1)} ${y.toFixed(1)}h0.1`)
    .join(""),
);
const installs = count(track(0).to(48_213, span(0.6, mapDuration - 1.4), { curve: ease.out }), {
  rate: 24,
});
const nations = count(track(0).to(112, span(0.9, mapDuration - 1.8), { curve: ease.out }), {
  rate: 12,
});
const routesNodes = routes.map((geometry, i) => {
  const start = 0.8 + i * 0.08;
  const trip = span(start, 0.9);
  return [
    shape({
      key: `route${i}`,
      geometry,
      stroke: { paint: C.accent, width: 1.6 },
      opacity: 0.65,
      draw: track(0).to(1, trip, { curve: ease.linear }),
    }),
    shape({
      geometry,
      stroke: { paint: C.accent, width: 4, cap: "round" },
      trim: track<Vec>([0, 0])
        .to([0, 0.08], span(start, 0.08), { curve: ease.linear })
        .to([0.92, 1], span(start + 0.08, 0.82), { curve: ease.linear })
        .to([1, 1], span(start + 0.9, 0.08), { curve: ease.linear }),
    }),
  ];
});
const counters = group([
  icon({ icon: download, at: [64, 128], size: 26, color: C.accent, stroke: { width: 1.5 } }),
  text(
    { font: mono, size: 14, at: [100, 148], anchor: "baseline-left", fill: C.soft },
    "installs this week",
  ),
  text({ font: mono, size: 54, at: [64, 202], anchor: "baseline-left", fill: C.text }, installs),
  icon({ icon: icons, at: [64, 278], size: 26, color: C.accent, stroke: { width: 1.5 } }),
  text(
    { font: mono, size: 14, at: [100, 298], anchor: "baseline-left", fill: C.soft },
    "countries",
  ),
  text({ font: mono, size: 54, at: [64, 352], anchor: "baseline-left", fill: C.text }, nations),
]);
export const mapShot: SceneElement = group([
  group({ at: [330, 70] }, [
    shape({
      geometry: land,
      stroke: { paint: C.muted, width: 3.6, cap: "round" },
      opacity: track(0).to(0.55, span(0.1, 0.85)),
    }),
    routesNodes,
    CITY_POINTS.map((at, i) =>
      shape({
        key: `pin${i}`,
        geometry: circle(5),
        at,
        fill: theme.background,
        stroke: { paint: C.accent, width: 2.5 },
        scale: track(0).to(1, span(0.7 + i * 0.06, 0.4), { curve: ease.pop }),
      }),
    ),
  ]),
  counters,
  caption(
    "map.route(from, to)",
    "Sample installs by country, with great-circle routes",
    "@svjeez/geo · @svjeez/icons",
  ),
]);
