/**
 * Claude Pelican 1, the launch film: one pelican riding round a small world, a new medium each chapter. Each shot lives
 * in `shots/` and plays on its own clock; `shot()` crossfades them, and the shots' keyed `horizon` arcs morph across each
 * seam (`share`), so the world bends from one chapter's shape into the next while the pelican rides on.
 */
import { durationOf, ease, exit, group, scene, series, span } from "svjeez";
import { odometer } from "./hud";
import { FADE, H, shot, W } from "./kit";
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

const film = series({ gap: -FADE, share: { keys: "horizon", curve: ease.inOut } }, [
  shot({ length: OPEN, first: true }, open()),
  shot({ length: BLUEPRINT }, blueprint()),
  shot({ length: SUN }, sun()),
  shot({ length: POTTERY }, pottery()),
  shot({ length: KRAFT }, kraft()),
  shot(
    { length: LACE },
    // Lace fades out before Watercolour fades in: fading the rainy painting in over the textured doily rastered every doily filter again each frame (41 fps in svjeez perf).
    group({ motion: exit(span(LACE - 2 * FADE, FADE), { curve: ease.inOut }) }, lace()),
  ),
  shot({ length: WATERCOLOUR }, watercolour()),
  shot({ length: SOURCE }, source()),
  shot({ length: THEORY }, theory()),
  shot({ length: GLOBE }, globe()),
  shot({ length: TITLE, last: true }, title()),
]);

const duration = durationOf(film);

export default scene(
  {
    size: [W, H],
    duration,
    title: "Claude Pelican 1",
    desc: "One white pelican rides a small road bike around a round world, and every chapter changes the medium: a pencil line on ivory, a chalk cyanotype bridge, the burning limb of the sun, a black-figure frieze on a Greek vase, three friends screen-printed on kraft paper, a lace doily on black velvet, a watercolour hill in the rain, the pelican's own source code changing its colours, the geometry of its pedalling leg, and its route traced across a turning globe. The horizon bends from one chapter's world into the next, and a small odometer counts the kilometres. It closes on the name Claude Pelican 1: one pelican, every style.",
    loop: false,
    still: duration - 1,
  },
  () => group([film, odometer({ length: duration })]),
);
