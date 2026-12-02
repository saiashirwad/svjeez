import { createRequire } from "node:module";
import { globe, globeShape, sun } from "@svjeez/geo";
import type { LonLat, Topology } from "@svjeez/geo";
import { blur, circle, group, scene, shape, span, text } from "svjeez";
import { mono, theme } from "../theme";

// oxlint-disable-next-line typescript/no-unsafe-assignment -- world-atlas ships this TopoJSON asset without TypeScript declarations.
const world: Topology = createRequire(import.meta.url)("world-atlas/countries-110m.json");

const DAY = 24;
const RADIUS = 226;
const SOLSTICE = Date.UTC(2026, 5, 21);
const hour = (t: number) => new Date(SOLSTICE + t * 3_600_000);

const earth = globe(world, {
  radius: RADIUS,
  facing: [sun(hour(0))[0] + 72, 22],
  turn: { by: -360, when: span(0, DAY) },
  simplify: 0.8,
});

const CITIES: ReadonlyArray<{ readonly name: string; readonly at: LonLat }> = [
  { name: "London", at: [-0.13, 51.51] },
  { name: "Cairo", at: [31.24, 30.04] },
  { name: "Delhi", at: [77.21, 28.61] },
  { name: "Tokyo", at: [139.69, 35.69] },
  { name: "Sydney", at: [151.21, -33.87] },
  { name: "São Paulo", at: [-46.63, -23.55] },
  { name: "New York", at: [-74.0, 40.71] },
  { name: "Los Angeles", at: [-118.24, 34.05] },
];

const label = { fill: theme.text } as const;

export default scene(
  {
    fonts: { sans: mono },
    size: [960, 540],
    duration: DAY,
    title: "A day on a turning globe",
    desc: "A globe with real country outlines turns once through the 24 hours of the June solstice. Night covers the right side and its edge glows orange, and eight cities ride the globe with their names, fading out as they pass behind it.",
    theme,
    still: 12,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      group({ offset: [656, 270] }, [
        shape({
          geometry: circle(RADIUS + 14),
          offset: [0, 0],
          fill: theme.cyan,
          opacity: 0.08,
          effects: [blur(10)],
        }),
        shape({ geometry: earth.sphere, fill: theme.raised }),
        globeShape({ of: earth.land, fill: theme.cyan }),
        globeShape({ of: earth.night(hour), fill: "#000000", opacity: 0.5 }),
        globeShape({
          of: earth.terminator(hour),
          stroke: { paint: theme.orange, width: 10 },
          opacity: 0.35,
          effects: [blur(6)],
        }),
        shape({
          geometry: earth.sphere,
          stroke: { paint: theme.cyan, width: 1 },
          opacity: 0.3,
        }),
        CITIES.map((city) =>
          group({ key: city.name, ...earth.place(city.at) }, [
            shape({ geometry: circle(3), fill: theme.orange }),
            text({ ...label, size: 11, at: [6, -6], anchor: "baseline-left" }, city.name),
          ]),
        ),
      ]),
      group({ offset: [64, 200] }, [
        text(
          { ...label, size: 11, fill: theme.orange, at: [0, 10], anchor: "baseline-left" },
          "21 JUNE 2026",
        ),
        text({ ...label, size: 32, at: [0, 54], anchor: "baseline-left" }, "A day, turning"),
        text(
          {
            ...label,
            size: 13,
            fill: theme.muted,
            at: [0, 84],
            anchor: "baseline-left",
            width: 260,
          },
          "Real coastlines on a globe that turns once, with night on the right.",
        ),
      ]),
    ]),
);
