import type { Vec } from "svjeez";
import { circle, ease, ellipse, group, path, scene, shape, span, tokens, track } from "svjeez";
import { pelican } from "../../../examples/pelican-launch/rig";

const theme = tokens({
  light: { sky: "#b6e7fb", cloud: "#fffdf7", hill: "#83d3a3", grass: "#49ae85" },
  dark: { sky: "#304974", cloud: "#879bce", hill: "#357f79", grass: "#20615b" },
});
const ink = "#172e40";

export const meadowLook = {
  line: ink,
  width: 1.1,
  body: "#fffef6",
  wing: "#fff4dc",
  beak: "#ffbe38",
  pouch: "#ff854f",
  frame: "#e14e37",
  tyre: ink,
  metal: "#355367",
  far: 1,
  detail: true,
} as const;

export default scene(
  {
    title: "One more lap",
    desc: "A white pelican pedals a red bicycle past rolling green hills under a butter-yellow sun.",
    size: [480, 360],
    duration: 2,
    theme,
    still: 0.25,
  },
  () => [
    shape({ geometry: circle(155), at: [240, 167], fill: theme.sky }),
    shape({ geometry: circle(40), at: [146, 79], fill: "#ffca44" }),
    (
      [
        [79, 117],
        [345, 168],
        [306, 142],
      ] as const
    ).map(([x, y], i) =>
      shape({
        geometry: path.parse("M0 0Q1 -14 18 -13C22 -42 63 -41 66 -16Q86 -18 89 0Z"),
        at: [x, y],
        scale: i === 2 ? 0.55 : 1,
        fill: theme.cloud,
      }),
    ),
    shape({ geometry: path.parse("M45 281Q106 162 240 239Q356 149 435 281Z"), fill: theme.hill }),
    shape({ geometry: path.parse("M24 303Q101 217 232 266Q367 209 456 303Z"), fill: theme.grass }),
    shape({ geometry: ellipse(227, 20), at: [240, 305], fill: "#f6cf82" }),
    shape({ geometry: ellipse(131, 5), at: [240, 307], fill: "#d19b5b" }),
    [296, 315].map((y, i) =>
      shape({
        geometry: ellipse(i === 1 ? 4 : 12, 1.6),
        at: track<Vec>([400, y]).to([80, y], span(i * 0.4, 1.6), { curve: ease.linear }),
        opacity: track(0)
          .to(1, span(i * 0.4, 0.2))
          .to(0, span(i * 0.4 + 1.4, 0.2)),
        fill: "#fff0bd",
      }),
    ),
    group(
      { at: [215, 306], scale: 1.65, origin: "own" },
      pelican({
        look: meadowLook,
      }),
    ),
  ],
);
