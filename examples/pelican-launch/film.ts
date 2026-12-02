/**
 * Claude Pelican 1, the launch film: one pelican riding round a small world, a new medium each chapter. Each shot lives
 * in `shots/` and plays on its own clock; the timeline overlaps them by one `FADE`, and `shot()` crossfades them.
 */
import { ease, exit, group, scene, span, timeline } from "svjeez";
import { odometer } from "./hud";
import { FADE, fonts, H, shot, W } from "./kit";
import { BLUEPRINT, blueprint } from "./shots/blueprint";
import { GLOBE, globe } from "./shots/globe";
import { KRAFT, kraft } from "./shots/kraft";
import { LACE, lace } from "./shots/lace";
import { OPEN, open } from "./shots/open";
import { POTTERY, pottery } from "./shots/pottery";
import { SOURCE, source } from "./shots/source";
import { SUN, sun } from "./shots/sun";
import { THEORY, theory } from "./shots/theory";
import { TITLE, title } from "./shots/title";
import { WATERCOLOUR, watercolour } from "./shots/watercolour";

const t = timeline(
  {
    open: OPEN,
    blueprint: BLUEPRINT,
    sun: SUN,
    pottery: POTTERY,
    kraft: KRAFT,
    lace: LACE,
    watercolour: WATERCOLOUR,
    source: SOURCE,
    theory: THEORY,
    globe: GLOBE,
    title: TITLE,
  },
  { gap: -FADE },
);

const film = group([
  shot({ when: t.open, first: true }, open()),
  shot({ when: t.blueprint }, blueprint()),
  shot({ when: t.sun }, sun()),
  shot({ when: t.pottery }, pottery()),
  shot({ when: t.kraft }, kraft()),
  shot(
    { when: t.lace },
    // Lace fades out before Watercolour fades in: fading the rainy painting in over the textured doily rastered every doily filter again each frame (41 fps in svjeez perf).
    group({ motion: exit(span(LACE - 2 * FADE, FADE), { curve: ease.inOut }) }, lace()),
  ),
  shot({ when: t.watercolour }, watercolour()),
  shot({ when: t.source }, source()),
  shot({ when: t.theory }, theory()),
  shot({ when: t.globe }, globe()),
  shot({ when: t.title, last: true }, title()),
]);

export default scene(
  {
    fonts,
    size: [W, H],
    timeline: t,
    title: "Claude Pelican 1",
    desc: "One white pelican rides a small road bike around a round world, and every chapter changes the medium: a pencil line on ivory, a chalk cyanotype bridge, the burning limb of the sun, a black-figure frieze on a Greek vase, three friends screen-printed on kraft paper, a lace doily on black velvet, a watercolour hill in the rain, the pelican's own source code changing its colours, the geometry of its pedalling leg, and its route traced across a turning globe. A small odometer counts the kilometres. It closes on the name Claude Pelican 1: one pelican, every style.",
    loop: false,
    still: t.end - 1,
  },
  () => group([film, odometer({ length: t.end })]),
);
