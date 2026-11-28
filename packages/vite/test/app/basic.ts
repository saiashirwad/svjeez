import { circle, ease, enter, group, path, scene, shape, span, tokens, track } from "svjeez";

const theme = tokens({
  light: { background: "#fafafa" },
  dark: { background: "#18181b" },
});

export default scene(
  {
    size: [200, 120],
    duration: 4,
    title: "Hello",
    desc: "A curve draws itself, then a dot pops in above it.",
    theme,
    still: 3,
    loop: false,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      shape({
        geometry: path().moveTo([20, 100]).curveTo([60, 20], [140, 20], [180, 100]),
        stroke: { paint: "#FF5FA8", width: 4 },
        draw: track(0).to(1, span(0.2, 1.2)),
      }),
      shape({
        geometry: circle(8),
        offset: [100, 40],
        fill: "#3EE6D6",
        motion: enter(span(1.2, 0.5), { from: { scale: 0 }, curve: ease.pop }),
      }),
    ]),
);
