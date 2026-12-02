import { enter, group, picture, rect, scene, shape, span, text } from "svjeez";
import { mono, theme } from "../theme";

const photo = await picture.load(new URL("./portrait.png", import.meta.url));

const frames = [
  { label: "cover, face kept", at: 20, fit: "cover", focus: [0.5, 0.3], radius: 16, h: 110 },
  { label: "contain", at: 140, fit: "contain", focus: [0.5, 0.5], radius: 0, h: 110 },
  { label: "arch", at: 260, fit: "cover", focus: [0.5, 0.3], radius: 55, h: 150 },
] as const;

export default scene(
  { fonts: { sans: mono }, size: [380, 220], duration: 3, title: "Photo frames", loop: false },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      ...frames.map(({ label, at, fit, focus, radius, h }, i) =>
        group({ at: [at, 24], anchor: "top-left", motion: enter(span(0.2 + i * 0.2, 0.5)) }, [
          shape({ geometry: rect(110, h), fill: theme.border }),
          picture({
            src: photo,
            width: 110,
            height: h,
            fit,
            focus,
            clip: (own) =>
              rect(own.width, own.height, {
                radius: radius === 55 ? [55, 55, 0, 0] : radius,
              }),
          }),
          text({ size: 9, at: [0, 164], anchor: "top-left", fill: theme.text }, label),
        ]),
      ),
    ]),
);
