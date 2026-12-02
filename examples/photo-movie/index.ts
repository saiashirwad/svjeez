import { required } from "../required.ts";
import { google } from "@svjeez/fonts";
import {
  ease,
  enter,
  exit,
  group,
  picture,
  radial,
  rect,
  scene,
  sequence,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { PictureData, Vec } from "svjeez";
import { geist } from "../fonts/faces";

const serif = await google("Instrument Serif");
const load = (name: string) => picture.load(new URL(`./${name}.webp`, import.meta.url));

const [fjord, road, falls, river, camp, coast] = await Promise.all([
  load("fjord"),
  load("road"),
  load("falls"),
  load("river"),
  load("camp"),
  load("coast"),
]);

const frame = { width: 640, height: 268 };
const bar = (360 - frame.height) / 2;
const dissolve = 0.9;
const hold = 4;

interface Shot {
  readonly src: PictureData;
  readonly title: string;
  readonly focus: readonly [Vec, Vec];
  readonly zoom: readonly [number, number];
}

const shots: ReadonlyArray<Shot> = [
  {
    src: fjord,
    title: "I. The edge",
    focus: [
      [0.3, 0.8],
      [0.38, 0.62],
    ],
    zoom: [1.05, 1.3],
  },
  {
    src: road,
    title: "II. The road north",
    focus: [
      [0.15, 0.7],
      [0.75, 0.45],
    ],
    zoom: [1.3, 1.3],
  },
  {
    src: falls,
    title: "III. Spray",
    focus: [
      [0.5, 0.88],
      [0.5, 0.6],
    ],
    zoom: [1.6, 1.05],
  },
  {
    src: river,
    title: "IV. Cold water",
    focus: [
      [0.75, 0.3],
      [0.45, 0.75],
    ],
    zoom: [1.25, 1.35],
  },
  {
    src: camp,
    title: "V. Snowline",
    focus: [
      [0.5, 0.5],
      [0.68, 0.72],
    ],
    zoom: [1, 1.35],
  },
  {
    src: coast,
    title: "VI. Last light",
    focus: [
      [0.3, 0.5],
      [0.6, 0.45],
    ],
    zoom: [1.2, 1.1],
  },
];

const opening = span(0, 3.2);
const cuts = Array.from({ length: shots.length }, (_, i) =>
  span(opening.end - 0.6 + i * (hold - dissolve), hold),
);
const closing = span(required(cuts.at(-1)).end - 0.4, 3.6);
const duration = closing.end;

const title = (size: number, sub: string) =>
  group([
    text(
      {
        font: "serif",
        size,
        at: [320, 180],
        anchor: "center",
        fill: "#f3ede2",
        letterSpacing: size / 12,
      },
      "NORTHBOUND",
    ),
    text(
      {
        size: 10,
        at: [320, 180 + size * 0.75],
        anchor: "center",
        fill: "#f3ede299",
        letterSpacing: 3,
      },
      sub,
    ),
  ]);

export default scene(
  {
    fonts: { sans: geist, serif },
    size: [640, 360],
    duration,
    title: "Northbound, a film in six stills",
    still: required(cuts[2]).start + 2,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: "#000000" }),
      sequence({ when: opening }, [
        group({ motion: [enter(span(0.3, 1.2)), exit(span(2.2, 0.9))] }, [
          title(44, "A FILM IN SIX STILLS"),
        ]),
      ]),
      shots.map(({ src, title: name, focus, zoom }, i) =>
        sequence({ when: required(cuts[i]) }, [
          group(
            {
              motion: [
                enter(span(0, dissolve), { curve: ease.inOut }),
                i === shots.length - 1
                  ? exit(span(hold - dissolve, dissolve), { curve: ease.inOut })
                  : exit(span(hold - 0.1, 0.1)),
              ],
            },
            [
              picture({
                src,
                at: [0, bar],
                anchor: "top-left",
                width: frame.width,
                height: frame.height,
                focus: track<Vec>(focus[0]).to(focus[1], span(0, hold), { curve: ease.inOut }),
                zoom: track(zoom[0]).to(zoom[1], span(0, hold), { curve: ease.linear }),
              }),
              shape({
                geometry: rect(frame.width, frame.height),
                at: [0, bar],
                fill: radial({
                  stops: [
                    [0.55, "#00000000"],
                    [1, "#00000088"],
                  ],
                }),
              }),
              group(
                {
                  motion: [
                    enter(span(0.6, 0.8), { from: { opacity: 0, offset: [0, 6] } }),
                    exit(span(hold - dissolve - 0.6, 0.6)),
                  ],
                },
                [
                  text(
                    {
                      font: "serif",
                      size: 18,
                      at: [320, bar + frame.height + bar / 2],
                      anchor: "center",
                      fill: "#f3ede2",
                    },
                    name,
                  ),
                ],
              ),
            ],
          ),
        ]),
      ),
      sequence({ when: closing }, [
        group({ motion: [enter(span(0.5, 1)), exit(span(2.4, 1))] }, [
          title(30, "PHOTOGRAPHS FROM UNSPLASH"),
        ]),
      ]),
    ]),
);
