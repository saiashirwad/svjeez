import { measureTab, tab } from "@svjeez/tab";
import type { TabProps } from "@svjeez/tab";
import { group, scene, shape, text } from "svjeez";
import { geist } from "../fonts/faces";
import { theme } from "../theme";
import { SONG } from "./song.ts";

const props: TabProps = {
  score: SONG,
  font: geist,
  at: [40, 64],
  width: 880,
  colors: { line: theme.border, ink: theme.text, muted: theme.muted, accent: theme.orange },
  play: { start: 0.5, bpm: 100 },
  style: {
    strings: { opacity: 0.55 },
    bars: { opacity: 0.75 },
    stems: { opacity: 0.7 },
    beams: { opacity: 0.7 },
    flags: { opacity: 0.7 },
    dots: { opacity: 0.7 },
    measure: { opacity: 0.08 },
  },
};

const { size, end = 0 } = measureTab(props);

export default scene(
  {
    fonts: { sans: geist },
    size: [960, 64 + size[1] + 32],
    duration: Math.ceil(end + 1),
    title: "Guitar tab",
    desc: "A twenty-measure guitar piece in tablature over several lines, with rhythm stems and beams below the staff, slurs, slides, bends, vibrato, tuplets and a cursor playing through it.",
    theme,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      text(
        { weight: 600, size: 22, at: [40, 36], anchor: "top-left", fill: theme.text },
        "Song in E",
      ),
      tab(props),
    ]),
);
