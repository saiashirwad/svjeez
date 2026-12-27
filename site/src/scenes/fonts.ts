import { google } from "@svjeez/fonts";
import { ease, enter, exit, group, path, rect, scene, shape, span, text, track } from "svjeez";
import { mono, theme } from "../../../examples/theme";
import { chrome } from "./kit";

const D = 9;
const LEFT = 36;

const display = await google("Archivo Black");
const italic = await google("ABeeZee", { italic: true });

/** Letter by letter, since a text() draws all of its outlines at once. The space draws nothing, but takes its turn. */
const letters = display
  .path("Aa Type", { size: 76, x: LEFT, y: 152 })
  .glyphs.map(({ d }) => d && path.parse(d));

export default scene(
  {
    size: [504, 340],
    duration: D,
    title: "Your fonts, embedded",
    desc: "The words Aa Type draw on as outlines in an embedded display font and fill in. Below, real text in an embedded italic and a monospaced font.",
    theme,
    still: D - 2,
  },
  (canvas) =>
    group([
      chrome(canvas.size, "fonts.ts"),
      group({ motion: exit(span(D - 0.5, 0.5)) }, [
        letters.map(
          (geometry, i) =>
            geometry &&
            shape({
              key: `outline${i}`,
              geometry,
              stroke: { paint: theme.blue, width: 1.5 },
              draw: track(0).to(1, span(0.3 + i * 0.12, 0.9), { curve: ease.inOut }),
            }),
        ),
        letters.map(
          (geometry, i) =>
            geometry &&
            shape({
              key: `fill${i}`,
              geometry,
              fill: theme.text,
              motion: enter(span(1.3 + i * 0.08, 0.5), { from: { offset: [0, 10] } }),
            }),
        ),
        text(
          {
            font: italic,
            size: 26,
            at: [LEFT, 208],
            fill: theme.text,
            motion: enter(span(2.4, 0.6), { from: { offset: [0, 8] } }),
          },
          "Real text, measured to the pixel.",
        ),
        group({ at: [LEFT, 226], motion: enter(span(3.2, 0.6), { from: { offset: [0, 8] } }) }, [
          shape({
            geometry: rect(canvas.width - 2 * LEFT, 62, { radius: 10 }),
            fill: theme.surface,
          }),
          text(
            { font: mono, size: 13, at: [18, 27], fill: theme.muted },
            'const display = await google("Archivo Black");',
          ),
          text(
            { font: mono, size: 13, at: [18, 49], fill: theme.green },
            'text({ font: display, size, fill }, "Aa Type")',
          ),
        ]),
        text(
          { size: 12, at: [LEFT, 318], fill: theme.border, motion: enter(span(4, 0.6)) },
          "Subset to the glyphs it draws. One file, no font requests.",
        ),
      ]),
    ]),
);
