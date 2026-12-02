import { required } from "../../required.ts";
import { createRequire } from "node:module";
import { globe as makeGlobe, globeShape } from "@svjeez/geo";
import type { LonLat, Topology } from "@svjeez/geo";
import { alpha, circle, ease, enter, group, radial, rect, shape, span, text, track } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { caption, chapter, H, W, horizon } from "../kit";
import { studio } from "../looks";
import { pelican } from "../rig";

export const GLOBE = 8;

// oxlint-disable-next-line typescript/no-unsafe-assignment -- world-atlas ships this TopoJSON asset without TypeScript declarations.
const world: Topology = createRequire(import.meta.url)("world-atlas/countries-110m.json");

const ink = "#3B3226";
const paper = "#EFE8D8";
const sea = "#A9C0C1";
const land = "#EADFBF";
const coast = "#6E5F47";
const route = "#C2492B";

/** The Danube Delta to Lake Chad: a great white pelican's winter crossing of the Sahara. */
const PLACES: ReadonlyArray<{ readonly at: LonLat; readonly name: string; readonly label: Vec }> = [
  { at: [29.6, 45.2], name: "DANUBE DELTA", label: [12, -12] },
  { at: [14.1, 13.0], name: "LAKE CHAD", label: [16, 4] },
];

const [FROM, TO] = [required(PLACES[0]).at, required(PLACES[1]).at];

/** The globe's rim is the shared horizon: the pelican rides its top while the Earth turns beneath it. */
const rim = horizon(260, 420);
const R = rim.radius;
const SORTIE = span(0.9, GLOBE - 1.8);
const SEAT = rim.at(0.45 * W);

/** North up, looking at the Mediterranean: Europe under the rim, the Sahara at the bottom of the frame. */
const earth = makeGlobe(world, {
  radius: R,
  facing: [16, 12],
  turn: { by: 10, when: span(0, GLOBE) },
  canvas: { size: [W, H], center: rim.center },
  simplify: 0.3,
  tolerance: 2,
});

/** Light from the upper left, the limb darkening away from it: one static gradient over the whole disc. */
const shade = radial({
  center: [-0.35 * R, -0.45 * R],
  radius: 1.45 * R,
  stops: [
    [0, alpha("#FFFFFF", 0.22)],
    [0.45, alpha("#FFFFFF", 0)],
    [0.8, alpha(ink, 0.08)],
    [1, alpha(ink, 0.3)],
  ],
});

/** A thin pale atmosphere just outside the limb. */
const air = radial({
  center: [0, 0],
  radius: R + 18,
  stops: [
    [R / (R + 18), alpha(sea, 0.9)],
    [1, alpha(sea, 0)],
  ],
});

const pin = ({
  name,
  at,
  label,
  when,
}: {
  readonly name: string;
  readonly at: LonLat;
  readonly label: Vec;
  readonly when: number;
}) =>
  group(earth.place(at), [
    group(
      { motion: enter(span(when, 0.5), { from: { opacity: 0, scale: 0.6 }, curve: ease.out }) },
      [
        shape({ geometry: circle(4), fill: route }),
        shape({ geometry: circle(9), stroke: { paint: route, width: 1.2 } }),
        text(
          { font: "mono", size: 11, letterSpacing: 2, fill: ink, at: label, anchor: "top-left" },
          name,
        ),
      ],
    ),
  ]);

export const globe = (): SceneElement =>
  group([
    shape({ geometry: rect(W, H), fill: paper }),
    group({ at: rim.center }, [
      shape({ geometry: circle(R + 18), fill: air }),
      shape({ geometry: earth.sphere, fill: sea }),
      globeShape({ of: earth.graticule(15), stroke: { paint: alpha(ink, 0.14), width: 0.6 } }),
      globeShape({ of: earth.land, fill: land, stroke: { paint: coast, width: 0.7 } }),
      globeShape({ of: earth.borders, stroke: { paint: alpha(coast, 0.35), width: 0.5 } }),
      shape({ geometry: earth.sphere, fill: shade }),
      globeShape({
        of: earth.route(FROM, TO),
        stroke: { paint: route, width: 2.2, dash: [7, 6] },
        draw: track(0).to(1, SORTIE, { curve: ease.inOut }),
      }),
      pin({ ...required(PLACES[0]), when: 0.7 }),
      pin({ ...required(PLACES[1]), when: 1.1 }),
      group({ motion: earth.ride(FROM, TO, SORTIE, { curve: ease.inOut }) }, [
        shape({
          geometry: circle(6),
          fill: route,
          stroke: { paint: paper, width: 2 },
          motion: enter(span(0.9, 0.4), { from: { opacity: 0, scale: 0.4 }, curve: ease.out }),
        }),
      ]),
    ]),
    shape({
      key: "horizon",
      geometry: rim.visible(rim.reach),
      at: rim.center,
      stroke: { paint: ink, width: 1.6 },
    }),
    group({ at: SEAT.point, rotate: SEAT.angle, scale: 0.7, origin: "own" }, [
      pelican({ look: studio }),
    ]),
    chapter({ numeral: "X", medium: "Cartography", fill: ink, length: GLOBE }),
    caption({ when: [1.4, 5.2], fill: ink }, "Some days go the long way round."),
  ]);
