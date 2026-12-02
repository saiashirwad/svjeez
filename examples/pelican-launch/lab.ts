/** The same pelican rig in four surface treatments, side by side, for choosing textures. */
import { blur, ellipse, group, rect, scene, shape, text } from "svjeez";
import { displace } from "svjeez/fx";
import type { Child, SceneElement, Vec } from "svjeez";
import { fonts, H, W } from "./kit";
import { engraving, risoBlue, risoPink, studio, watercolor } from "./looks";
import { pelican } from "./rig";
import { coldPress, granulation, laidPaper, risoPaper, studioSweep } from "./textures";

const PW = W / 2;
const PH = H / 2;
const SCALE = 1.72;
const GROUND = 336;

/** One panel: its paper, a pelican standing on its ground line, a label in the corner. */
const panel = (
  {
    at,
    paper,
    label,
    ink,
  }: {
    readonly at: Vec;
    readonly paper: SceneElement;
    readonly label: string;
    readonly ink: `#${string}`;
  },
  children: Child,
): SceneElement =>
  group({ at, clip: rect(PW, PH) }, [
    paper,
    children,
    text(
      { font: "mono", size: 11, letterSpacing: 1.5, fill: ink, at: [18, 26], anchor: "top-left" },
      label,
    ),
  ]);

/** The rig, scaled to the panel and stood on its ground line. */
const rider = (child: SceneElement): SceneElement =>
  group({ at: [PW / 2 - 14, GROUND], scale: SCALE, origin: "own" }, child);

export default scene(
  { fonts, size: [W, H], duration: 2, title: "Claude Pelican 1: texture lab", loop: true },
  () =>
    group([
      panel({ at: [0, 0], paper: studioSweep({ w: PW, h: PH }), label: "STUDIO", ink: "#5A5247" }, [
        shape({
          geometry: ellipse(130, 7),
          at: [PW / 2, GROUND + 1],
          fill: "#2A2520",
          opacity: 0.25,
          effects: [blur(6)],
        }),
        rider(pelican({ look: studio })),
      ]),
      panel(
        { at: [PW, 0], paper: laidPaper(), label: "ENGRAVING · HAND-TINTED", ink: "#5A4630" },
        rider(pelican({ look: engraving })),
      ),
      panel(
        { at: [0, PH], paper: coldPress(), label: "WATERCOLOUR · COLD PRESS", ink: "#5B5048" },
        [
          group(
            {
              blend: "multiply",
              effects: [displace({ scale: 3, frequency: 0.05, seed: 6, octaves: 3 })],
            },
            rider(pelican({ look: watercolor })),
          ),
          granulation(),
        ],
      ),
      panel({ at: [PW, PH], paper: risoPaper(), label: "RISOGRAPH · TWO DRUMS", ink: "#0078BF" }, [
        group({ blend: "multiply" }, rider(group({ at: [1.4, 0.9] }, pelican({ look: risoPink })))),
        group({ blend: "multiply" }, rider(pelican({ look: risoBlue }))),
      ]),
    ]),
);
