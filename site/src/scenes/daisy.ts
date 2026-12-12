import { around, circle, ease, ellipse, moved, path, scene, shape, span, track } from "svjeez";

const petal = moved(ellipse(14, 28), [0, 52]);
const face = "M89 95v2 M111 95v2 M94 107q6 7 12 0";
const spin = track(0).to(360, span(0, 8), {
  curve: ease.linear,
});

export default scene({ title: "Daisy", size: [200, 200], duration: 8 }, () => [
  shape({
    geometry: around(10, petal),
    at: [100, 100],
    origin: "at",
    fill: "#FF705C",
    rotate: spin,
  }),
  shape({
    geometry: circle(34),
    at: [100, 100],
    fill: "#FFCC43",
  }),
  shape({
    geometry: path.parse(face),
    stroke: { paint: "#243046", width: 5, cap: "round" },
  }),
]);
