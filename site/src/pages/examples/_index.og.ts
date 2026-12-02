import { ogScene } from "@svjeez/og";
import { align, group, shape, rect } from "svjeez";
import { theme } from "@examples/theme";
import { backdrop, copy, fonts, mascot, timeline, cardWindow } from "../../og/kit";

const [W, H] = [250, 170];

const PAD = 18;

const example = ({ color, wide }: { color: typeof theme.red; wide: number }) =>
  group([
    shape({
      geometry: rect(wide, 14, { radius: 7 }),
      at: [PAD, PAD],
      fill: color,
    }),
    shape({
      geometry: rect(W - 2 * PAD, 10, { radius: 5 }),
      at: [PAD, PAD + 30],
      fill: theme.raised,
    }),
    shape({
      geometry: rect(W - 2 * PAD - 54, 10, { radius: 5 }),
      at: [PAD, PAD + 50],
      fill: theme.raised,
    }),
    shape({
      geometry: rect(W - 2 * PAD, 40, { radius: 8 }),
      at: [PAD, PAD + 74],
      fill: color,
      opacity: 0.15,
    }),
  ]);

export default ogScene(
  {
    fonts,
    theme,
    title: "Examples",
    desc: "Three small windows, fanned out, each holding an svjeez example.",
  },
  () =>
    group([
      backdrop(),
      cardWindow(
        { size: [W, H], at: [790, 310], rotate: -9, title: "charts.ts" },
        example({ color: theme.blue, wide: 110 }),
      ),
      cardWindow(
        { size: [W, H], at: [1040, 335], rotate: 7, title: "globe.ts" },
        example({ color: theme.green, wide: 80 }),
      ),
      mascot({ at: [945, 138], size: 150, pose: { tilt: -6, look: [-3, 6] } }),
      cardWindow(
        { size: [W, H], at: [915, 205], rotate: -2, title: "code.ts" },
        example({ color: theme.magenta, wide: 140 }),
      ),
      timeline({ active: 2, accent: theme.magenta }),
      align(
        { place: "left", inset: 80 },
        copy({
          title: "Examples",
          titleSize: 110,
          text: "Charts, code, globes, math and more. Each one a single SVG.",
          note: "examples · all in TypeScript",
        }),
      ),
    ]),
);
