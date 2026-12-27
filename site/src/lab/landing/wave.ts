import { ease, group, line, scene, shape, span, track } from "svjeez";

const [rise, fall] = span(0, 0.6).chain(0.6);

const pulse = (low: number, bar: number) =>
  track(low)
    .to(1, rise, { curve: ease.inOut })
    .to(low, fall, { curve: ease.inOut })
    .loop(fall.end, { phase: bar * -0.08 });

export default () =>
  scene({ size: [480, 280], duration: fall.end, title: "A wave" }, () =>
    group(
      Array.from({ length: 20 }, (_, bar) =>
        shape({
          geometry: line([50 + bar * 20, 240], [50 + bar * 20, 40]),
          stroke: { paint: "#FF5A5F", width: 10, cap: "round" },
          draw: pulse(0.15, bar),
          opacity: pulse(0.35, bar),
        }),
      ),
    ),
  );
