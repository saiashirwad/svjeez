import { google } from "@svjeez/fonts";
import { ease, enter, exit, group, path, rect, scene, shape, span, text, track } from "svjeez";
import { mono, theme } from "../theme";

const display = await google("Archivo Black");
const body = await google.family("ABeeZee", [{ weight: 400 }, { weight: 400, italic: true }]);

const WORD = "Typography";
const PANGRAM = "Sphinx of black quartz, judge my vow.";

/** An outline per letter, at the size that makes the word 760 wide. */
const letters = display
  .path(WORD, { size: 760 / display.measure(WORD, 1), x: 100, y: 210 })
  .glyphs.map(({ d }) => path.parse(d));

const name = { font: "mono", size: 12, anchor: "baseline", fill: theme.muted } as const;

const rise = (at: number) => enter(span(at, 0.5), { from: { offset: [0, 8] } });

export default scene(
  {
    fonts: { sans: body, mono },
    size: [960, 540],
    duration: 8,
    title: "Type specimen",
    desc: "Two typefaces: a display face drawn on as outlines, then body text in a regular and an italic.",
    theme,
    still: 5,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      group({ motion: exit(span(7.4, 0.6), { curve: ease.in }) }, [
        letters.map((geometry, i) =>
          shape({
            geometry,
            stroke: { paint: theme.orange, width: 2 },
            draw: track(0).to(1, span(0.2 + i * 0.1, 1), { curve: ease.inOut }),
          }),
        ),
        letters.map((geometry, i) =>
          shape({ geometry, fill: theme.blue, motion: rise(1 + i * 0.08) }),
        ),
        text({ ...name, at: [480, 270], motion: rise(1.8) }, "Archivo Black"),
        group({ motion: rise(2.2) }, [
          text({ size: 28, at: [480, 330], anchor: "baseline", fill: theme.text }, PANGRAM),
          text(
            { italic: true, size: 28, at: [480, 372], anchor: "baseline", fill: theme.magenta },
            "Pack my box with five dozen liquor jugs.",
          ),
        ]),
        shape({
          geometry: rect(body.face(400).measure(PANGRAM, 28), 2, { radius: 1 }),
          at: [480, 390],
          anchor: "top",
          fill: theme.orange,
          scale: track(0).to(1, span(2.6, 0.6)),
        }),
        text({ ...name, at: [480, 420], motion: rise(2.8) }, "ABeeZee"),
      ]),
    ]),
);
