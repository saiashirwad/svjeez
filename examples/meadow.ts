import { google } from "@svjeez/fonts";
import {
  around,
  circle,
  ellipse,
  group,
  linear,
  moved,
  path,
  rect,
  shape,
  span,
  text,
  tokens,
  track,
} from "svjeez";
import type { Child, Vec } from "svjeez";
import { blip, jumps } from "./blip.ts";
import { theme } from "./colors.ts";

export const round = await google.family("Nunito", [{ weight: 700 }, { weight: 900 }]);
export const t = {
  ...theme,
  ...tokens({
    light: {
      ink: "#142E40",
      cloud: "#FFFFFF",
      sky: "#B7E8FE",
      peach: "#FFD2A6",
      lilac: "#CEC5FF",
      mist: "#FFF9D9",
      hill: "#8ED2AF",
      grass: "#B7E378",
      dusk: "#A49BDD",
      orchard: "#FFAE76",
      bubble: "#FFFDF4",
      trackBed: "#FFFDF0",
      sea: "#09765D",
      poppy: "#DE4A32",
    },
    dark: {
      ink: "#FFF8DE",
      cloud: "#395473",
      sky: "#133657",
      peach: "#612E42",
      lilac: "#30235A",
      mist: "#325374",
      hill: "#215659",
      grass: "#29705D",
      dusk: "#534780",
      orchard: "#854859",
      bubble: "#152C42",
      trackBed: "#293A58",
      sea: "#69EDBF",
      poppy: "#FF876B",
    },
  }),
};
const cloud = path.parse(
  "M0 0Q-15 -2 -9 -14Q-5 -23 7 -21C10 -41 29 -42 36 -33C49 -60 79 -47 79 -25C104 -24 107 0 90 0Z",
);
const flower = around(6, moved(ellipse(3.2, 6), [0, 6]));
export const meadow = (sky: "sky" | "peach" | "lilac", duration: number) => {
  const back = sky === "sky" ? t.hill : sky === "peach" ? t.orchard : t.dusk;
  const drift = track<Vec>([0, 0])
    .to([28, 0], span(0, duration / 2))
    .to([0, 0], span(duration / 2, duration / 2));
  return group([
    shape({
      geometry: rect(600, 450),
      fill: linear({ from: [0, 0], to: [0, 400], stops: [t[sky], t.mist] }),
    }),
    shape({ geometry: circle(39), at: [512, 61], fill: sky === "lilac" ? "#FFF6BE" : "#FFCA43" }),
    sky === "lilac" && shape({ geometry: circle(32), at: [526, 49], fill: t.lilac }),
    group({ at: drift }, [
      shape({ geometry: cloud, at: [16, 76], scale: 0.9, fill: t.cloud }),
      shape({ geometry: cloud, at: [494, 96], scale: 0.82, fill: t.cloud }),
    ]),
    shape({
      geometry: path.parse("M0 312Q83 248 217 323T445 312Q537 265 600 285V450H0Z"),
      fill: back,
    }),
    shape({ geometry: path.parse("M0 347Q163 290 358 354Q483 387 600 317V450H0Z"), fill: t.hill }),
    shape({ geometry: path.parse("M0 362Q215 325 600 375V450H0Z"), fill: t.grass }),
    (
      [
        [22, 407],
        [146, 431],
        [565, 389],
        [522, 432],
        [586, 420],
      ] as const
    ).map((at) =>
      group({ at }, [
        shape({ geometry: flower, fill: "#FFFEF1" }),
        shape({ geometry: circle(3.8), fill: "#FFAB21" }),
      ]),
    ),
  ]);
};

// Blip lands just as the explanation changes.
export const narrator = (landings: ReadonlyArray<number>, caption: Child) => {
  const hop = jumps(landings.map((land) => ({ land, height: 14 })));
  return group([
    shape({ geometry: ellipse(50, 8), at: [89, 410], fill: "#478A44", opacity: 0.32 }),
    group(
      { at: [18, 302], origin: "at", scale: 0.68 },
      blip({
        feet: {},
        blinks: landings,
        body: { offset: hop.body },
        stretch: hop.stretch,
        bulb: hop.bulb,
      }),
    ),
    shape({ geometry: path.parse("M166 380L142 395L182 394Z"), fill: t.bubble }),
    shape({ geometry: rect(387, 76, { radius: 26 }), at: [160, 340], fill: t.bubble }),
    group({ at: [353, 378] }, caption),
  ]);
};
export const heading = (title: string) =>
  text({ at: [300, 62], anchor: "center", size: 30, weight: 900, fill: t.ink }, title);
