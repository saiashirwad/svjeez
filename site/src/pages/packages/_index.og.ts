import { required } from "../../required.ts";
import { ogScene } from "@svjeez/og";
import { grid, group } from "svjeez";
import { theme } from "@examples/theme";
import { backdrop, chip, copy, fonts, mascot, sparkle } from "../../og/kit";
import { packages } from "../../packages";

const colors = [
  theme.yellow,
  theme.red,
  theme.orange,
  theme.green,
  theme.cyan,
  theme.blue,
  theme.magenta,
];

const COLUMNS = 4;
const [W, H, GAP] = [248, 42, 10];

/** The top of the shelf of chips. */
const SHELF = 560 - Math.ceil(packages.length / COLUMNS) * (H + GAP);

export default ogScene(
  {
    fonts,
    theme,
    title: "Packages",
    desc: "A shelf of the svjeez packages, each as a small chip.",
  },
  () =>
    group([
      backdrop(),
      group(
        { at: [80, 64], anchor: "top-left" },
        copy({
          title: "Packages",
          titleSize: 88,
          text: `${packages.length} small packages around one core.`,
          width: 1040,
        }),
      ),
      mascot({
        at: [1010, SHELF - 92],
        size: 130,
        pose: {
          tilt: 180,
          stretch: [0.95, 1.05],
          look: [0, 3],
          lit: true,
          feet: { left: [-8, 10], right: [10, 16], kick: 25 },
        },
      }),
      sparkle({ at: [925, SHELF - 110], size: 12 }),
      sparkle({ at: [1100, SHELF - 70], size: 9 }),
      grid(
        { columns: COLUMNS, gap: GAP, at: [80, SHELF], anchor: "top-left" },
        packages.map(({ name }, i) =>
          chip({
            label: name,
            color: required(colors[i % colors.length]),
            size: [W, H],
          }),
        ),
      ),
    ]),
);
