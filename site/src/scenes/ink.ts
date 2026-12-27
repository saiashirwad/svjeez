import { strokeFont } from "@svjeez/fonts/handwriting";
import { required } from "../required.ts";
import {
  ease,
  enter,
  exit,
  group,
  length,
  path,
  rect,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { brush } from "svjeez/draw";
import { theme } from "../../../examples/theme";
import { chrome } from "./kit";

const W = 504;
const H = 340;
const D = 9;

/** The four letters in "hello" from EMS Allure, a single-line script (SIL OFL 1.1, see `examples/fonts/EMSAllure-OFL.txt`). */
const allure = strokeFont(`<font>
<glyph unicode="h" horiz-adv-x="561" d="M-31.5 183L113 315L343 482L447 605L469 702L394 718L324 662L255 586L180 457L101 309L12.6 31.5L110 148L192 252L287 315L328 334L350 312L340 261L290 183L261 75.6L284 18.9L350 18.9L413 63L482 129L529 183"/>
<glyph unicode="e" horiz-adv-x="346" d="M66.1 170L148 211L217 249L252 306L239 350L180 356L63 287L15.8 252L-34.6 192L-66.1 139L-72.4 88.2L-50.4 44.1L31.5 9.45L170 44.1L214 81.9L277 135L315 183"/>
<glyph unicode="l" horiz-adv-x="261" d="M-25.2 176L91.4 265L239 428L346 589L394 662L381 709L312 718L243 674L148 532L41 340L-28.4 198L-50.4 85.1L-22 25.2L44.1 18.9L120 53.6L195 132L230 183"/>
<glyph unicode="o" horiz-adv-x="391" d="M195 337L142 365L66.1 315L-6.3 233L-40.9 161L-56.7 75.6L12.6 9.45L101 40.9L183 110L230 208L239 246L239 284L220 284M167 158L183 101L214 72.4L255 75.6L296 110L359 183"/>
</font>`);

const strokes = allure
  .path("hello", { size: 150, x: 44, y: 210 })
  .split(/(?=M)/)
  .map((d) => path.parse(d));

const writing = span(0.6, 3.05);
const paced = writing.pace(strokes.map(length), { gap: 0.04 });

const swash: ReadonlyArray<Vec> = [
  [44, 259],
  [103, 265.5],
  [238, 256],
  [358, 256],
  [450, 265],
];
const inking = span(writing.end + 0.3, 1.1);

export default scene(
  {
    size: [W, H],
    duration: D,
    title: "Ink and handwriting",
    desc: "The word hello is handwritten stroke by stroke from a single-line font, then a brush swash is inked underneath it.",
    theme,
    still: D - 2,
  },
  () => [
    chrome([W, H], "ink.ts"),
    group({ motion: exit(span(D - 0.5, 0.5)) }, [
      strokes.map((geometry, i) =>
        shape({
          key: `stroke${i}`,
          geometry,
          stroke: { paint: theme.text, width: 5, cap: "round", join: "round" },
          draw: track(0).to(1, required(paced[i]), { curve: ease.linear }),
        }),
      ),
      shape({
        geometry: brush(swash, [0, 2, 7, 8, 9, 7, 8, 7, 6, 2, 0]),
        fill: theme.orange,
        clip: track(rect(44, H)).to(rect(450, H), inking, { curve: ease.inOut }),
      }),
      text(
        {
          size: 12,
          at: [44, H - 28],
          fill: theme.border,
          motion: enter(span(inking.start + 1, 0.6), { from: { offset: [0, 6] } }),
        },
        "shape({ geometry: brush(swash, [0, 2, 7, 8, 9, 7, 8, 7, 6, 2, 0]), fill })",
      ),
    ]),
  ],
);
