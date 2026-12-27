import {
  alpha,
  along,
  circle,
  ease,
  ellipse,
  enter,
  exit,
  group,
  length,
  line,
  path,
  pointAt,
  radial,
  ride,
  shape,
  span,
  spline,
  track,
} from "svjeez";
import type { GroupProps, Span, Vec } from "svjeez";

import { MAP, t } from "./kit";
import { CINDER, PLACES } from "./places";

const ROAD = spline([
  PLACES.bramblecott.at,
  [286, 266.5],
  PLACES.ford.at,
  [396, 321.3],
  PLACES.elder.at,
  [520, 321.3],
  PLACES.pass.at,
  [640, 303.6],
  PLACES.ashfall.at,
  [742, 303.6],
  CINDER,
]);

/** When the traveller comes past `place`. */
const reach = (place: Vec): number => {
  const away = along(ROAD, 961).map(([x, y]) => Math.hypot(x - place[0], y - place[1]));

  return t.journey.start + (t.journey.duration * away.indexOf(Math.min(...away))) / 960;
};

const PAN = 1.1;

interface Stop {
  readonly when: Span;
  readonly on: Vec;
  /** How much of the map it shows from side to side. */
  readonly width: number;
}

const STOPS: ReadonlyArray<Stop> = [
  { when: span(t.approach.start, PAN), on: PLACES.bramblecott.at, width: 300 },
  ...[PLACES.ford.at, PLACES.elder.at, PLACES.pass.at, PLACES.ashfall.at].map((on) => ({
    when: span(reach(on) - PAN * 0.8, PAN),
    on,
    width: 320,
  })),
  {
    when: span(t.volcano.start - PAN * 0.6, PAN),
    on: [CINDER[0] - 6, CINDER[1] - 22],
    width: 210,
  },
  { when: span(t.home.start, PAN), on: [480, 270], width: 960 },
];

/** What a group takes to be seen through the camera that follows the road. */
export const cameraTransform: GroupProps = {
  origin: "own",
  at: STOPS.reduce(
    (at, { when, on: [x, y], width }) =>
      at.to([480 - (x * 960) / width, 270 - (y * 960) / width], when, { curve: ease.inOut }),
    track<Vec>([0, 0]),
  ),
  scale: STOPS.reduce(
    (scale, { when, width }) => scale.to(960 / width, when, { curve: ease.inOut }),
    track(1),
  ),
};

const smoke = group(
  {
    at: [CINDER[0], CINDER[1] - 54],
    motion: [enter(span(2.2, 0.6)), exit(span(t.end - 0.1, 0.1))],
    scale: track(0.5).to(1, span(0, 2.2)).loop(4.4),
  },
  [
    shape({
      geometry: ellipse(70, 52),
      fill: radial({
        center: [0, 0],
        radius: [70, 52],
        stops: [alpha(MAP.ember, 0.7), alpha(MAP.ember, 0)],
      }),
      opacity: track(0.55)
        .to(1, span(0, 1.1), { curve: ease.inOut })
        .to(0.55, span(1.1, 1.1), { curve: ease.inOut })
        .loop(2.2),
    }),
    [0, 1, 2].map((i) => {
      const [puff, drift] = span(i * 1.1, 0.3).chain(1.8);

      return shape({
        geometry: circle(6),
        at: [1, -6],
        fill: MAP.faded,
        motion: {
          opacity: track(0).to(0.55, puff).to(0, drift).loop(4.4),
          offset: track<Vec>([0, 0])
            .to([12 + i * 3, -38], drift)
            .loop(4.4),
          scale: track(0.5).to(2, drift).loop(4.4),
        },
      });
    }),
  ],
);

/** Each dash shows as the traveller passes it. */
export const dashes = Array.from({ length: Math.ceil(length(ROAD) / 9) }, (_, i) => {
  const from = (i * 9) / length(ROAD);

  return shape({
    geometry: line(
      pointAt(ROAD, from).point,
      pointAt(ROAD, Math.min(1, from + 5 / length(ROAD))).point,
    ),
    stroke: { paint: MAP.red, width: 2, cap: "round" },
    opacity: track(0).set(
      1,
      t.journey.at(Math.min(from * t.journey.duration, t.journey.duration - 0.01)),
    ),
  });
});

/**
 * What keeps moving while the camera does. It rides in a group of its own: Chromium rasters a zooming layer again
 * whenever something in it changes, and the whole map is too much to raster every frame.
 */
export const live = group(cameraTransform, [
  smoke,
  group(
    {
      motion: [
        ride(ROAD, track(0).to(1, t.journey, { curve: ease.linear })),
        {
          opacity: track(0)
            .set(1, t.journey.at(0, t.journey.duration - 0.01))
            .set(0, span(t.journey.end, t.volcano.duration)),
        },
      ],
    },
    [
      shape({ geometry: circle(5.5), fill: MAP.red, opacity: 0.25 }),
      shape({ geometry: circle(3), fill: MAP.red, stroke: { paint: MAP.land, width: 1 } }),
    ],
  ),
  shape({
    geometry: path.parse("M-6 8l12 12M6 8l-12 12"),
    at: CINDER,
    stroke: { paint: MAP.red, width: 2.6, cap: "round" },
    motion: [
      enter(t.volcano.at(0, 0.5), { from: { scale: 0.3 }, curve: ease.pop }),
      exit(span(t.home.start, t.home.duration)),
    ],
  }),
]);
