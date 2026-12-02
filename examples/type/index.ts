import { group, run, scene, shape, span, stack, text, track, typed } from "svjeez";
import { geistText } from "../fonts/faces";
import { mono, theme } from "../theme";

const WIDTH = 416;

const glowing = track(theme.text)
  .to(theme.magenta, span(0.6, 0.5))
  .to(theme.text, span(2.2, 0.5))
  .loop(3);

const sentence = track("")
  .to("One word at a time, on one line.", span(0.5, 1.6))
  .to("", span(5.3, 0.4));

const command = track("")
  .to("git commit -m 'drafts'", span(0.6, 1.1))
  .to("git commit -m '", span(2.3, 0.35))
  .to("git commit -m 'offline drafts'", span(2.9, 0.9))
  .to("", span(5.2, 0.5));

export default scene(
  {
    fonts: { sans: geistText, mono },
    size: [480, 300],
    duration: 6,
    theme,
    title: "Type, measured",
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      stack({ at: [32, 32], anchor: "top-left", gap: 14 }, [
        text({ weight: 600, size: 24, fill: theme.text }, "Type, measured"),
        text({ size: 14, lineHeight: 1.5, width: WIDTH, fill: theme.muted }, [
          "Every run is measured with its own face when the scene compiles, so ",
          run({ weight: 600, fill: theme.text }, "semibold words"),
          " and ",
          run({ italic: true }, "an italic aside"),
          " wrap with the text around them, a ",
          run({ fill: theme.blue }, "colored phrase keeps its place"),
          ", and this word ",
          run({ weight: 600, fill: glowing }, "glows"),
          " without moving a letter.",
        ]),
        text({ font: "mono", size: 13, fill: theme.text }, [
          run({ fill: theme.magenta }, "const"),
          " total = ",
          run({ fill: theme.blue }, "42"),
          ";",
        ]),
        text({ size: 14, fill: theme.text }, typed(sentence, { by: "words" })),
        text({ font: "mono", size: 13, fill: theme.text }, ["$ ", typed(command, { caret: true })]),
      ]),
    ]),
);
