import { circle, ease, line, rect, scene, shape, shown, span, track } from "svjeez";
import { theme } from "../../../examples/theme";
import { chrome, skeleton } from "./kit";

const D = 4;
const BAR = 36;
const SIDEBAR = 84;
/** The left edge of the text and the diagram. */
const PAGE = SIDEBAR + 20;

const box = rect(35, 41, { radius: 8.5 });

export default scene(
  {
    size: [328, 264],
    duration: D,
    title: "In the docs",
    desc: "A documentation page with a sidebar, text and a diagram in which a packet travels from one box to the other.",
    theme,
    still: 1.5,
  },
  ({ size, height }) => [
    chrome(size, "Docs", { bar: BAR }),
    shape({
      geometry: rect(SIDEBAR - 0.5, height - BAR - 0.5, { radius: [0, 0, 12, 12] }),
      at: [0.5, BAR],
      fill: theme.surface,
    }),
    shape({
      geometry: line([SIDEBAR, BAR], [SIDEBAR, height]),
      stroke: { paint: theme.raised, width: 1 },
    }),
    shape({ geometry: rect(64, 22, { radius: 6 }), at: [10, 50], fill: theme.blue }),
    shape({ geometry: rect(34, 8, { radius: 4 }), at: [20, 57], fill: "#FFFFFF", opacity: 0.9 }),
    skeleton({ at: [20, 90], widths: [44, 52, 38, 48], gap: 24 }),
    shape({ geometry: rect(110, 13, { radius: 6.5 }), at: [PAGE, 52], fill: theme.text }),
    skeleton({ at: [PAGE, 82], widths: [200, 180] }),
    shape({
      geometry: rect(204, 96, { radius: 9 }),
      at: [PAGE, 124],
      fill: theme.surface,
      stroke: { paint: theme.raised, width: 1 },
    }),
    shape({ geometry: box, at: [135, 172], anchor: "center", fill: theme.blue, opacity: 0.18 }),
    shape({ geometry: box, at: [287, 172], anchor: "center", fill: theme.green, opacity: 0.18 }),
    shape({
      geometry: line([126, 172], [268, 172]),
      stroke: { paint: theme.border, width: 1.5, dash: [3, 4] },
    }),
    shape({
      geometry: circle(5),
      at: track([112, 172]).to([260, 172], span(0.4, 2.4), { curve: ease.inOut }),
      fill: theme.blue,
      opacity: shown(span(0, D)),
    }),
    skeleton({ at: [PAGE, 236], widths: [150] }),
  ],
);
