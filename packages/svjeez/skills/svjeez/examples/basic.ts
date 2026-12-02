import { circle, ease, enter, group, path, scene, shape, span, tokens, track } from "svjeez";

const theme = tokens({
  light: { background: "#FFFFFF", line: "#2C3038", accent: "#0A6CFF" },
  dark: { background: "#090A0C", line: "#98A0AD", accent: "#64D2FF" },
});

const curve = path().moveTo([24, 90]).curveTo([80, 16], [160, 16], [216, 90]);
const draw = span(0.2, 1.2);

export default scene(
  {
    size: [240, 120],
    duration: 2.5,
    title: "Basic scene",
    desc: "A curve draws on and a dot pops in at its end.",
    theme,
    still: 2.2,
    loop: false,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      shape({
        geometry: curve,
        stroke: { paint: theme.line, width: 2.5, cap: "round" },
        draw: track(0).to(1, draw, { curve: ease.inOut }),
      }),
      shape({
        geometry: circle(7),
        offset: [216, 90],
        fill: theme.accent,
        motion: enter(span(draw.end, 0.4), { from: { scale: 0 }, curve: ease.pop }),
      }),
    ]),
);
