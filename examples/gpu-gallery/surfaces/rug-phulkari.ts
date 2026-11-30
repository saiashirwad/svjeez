// A phulkari rug, 1600 x 1000, not tiled: a madder-red cloth worked in untwisted silk darning floats. A gold bagh
// of lozenges fills the field around a diamond medallion; lozenge and side bands border it; fringe hangs off the ends.
// Reused from apps/embroidery/src/work: silk (the five floss colours), baghLozenge, lozengeBand, sideBand, shiftPatch
// and satin (which lays the floats). The medallion and the lattice are laid out here.
import { path, scene, shape } from "svjeez";
import { lozengeBand, sideBand, silk } from "../../../apps/embroidery/src/work/embroidery.ts";
import { baghLozenge, satin, shiftPatch } from "../../../apps/embroidery/src/work/phulkari.ts";
import type { Patch } from "../../../apps/embroidery/src/work/phulkari.ts";
import { rugBody } from "./rug.ts";

const [X, Y, W, H] = [90, 20, 1420, 960];
const [CX, CY] = [X + W / 2, Y + H / 2];
const hearts = [silk.magenta, silk.green, silk.saffron, silk.ivory];

// Borders: a lozenge band along the top and bottom, a triangle band down each side.
const patches: Array<Patch> = [
  ...lozengeBand(W - 150, 54).map((p) => shiftPatch(p, [CX, Y + 62])),
  ...lozengeBand(W - 150, 54).map((p) => shiftPatch(p, [CX, Y + H - 62])),
  ...sideBand(56, 84, Y + 130, Y + H - 130).map((p) => shiftPatch(p, [X + 24, 0])),
  ...sideBand(56, 84, Y + 130, Y + H - 130, true).map((p) => shiftPatch(p, [X + W - 24, 0])),
];

// The field: a half-drop lattice of lozenges. Around the centre they are ivory and magenta, in a diamond of
// rings; elsewhere gold with a coloured heart.
for (let row = 0, y = Y + 150; y <= Y + H - 150; row++, y += 33) {
  for (let col = 0, x = X + 120 + (row % 2 ? 29 : 0); x <= X + W - 120; col++, x += 58) {
    const ring = Math.abs(x - CX) / 330 + Math.abs(y - CY) / 215;

    if (ring < 0.22) {
      patches.push(...baghLozenge([x, y], 50, 58, silk.ivory, { silk: silk.magenta, scale: 0.44 }));
    } else if (ring < 0.4) {
      patches.push(...baghLozenge([x, y], 50, 58, silk.magenta, { silk: silk.gold, scale: 0.44 }));
    } else if (ring < 0.46) {
      patches.push(...baghLozenge([x, y], 50, 58, silk.green, { silk: silk.ivory, scale: 0.44 }));
    } else {
      patches.push(
        ...baghLozenge([x, y], 50, 58, silk.gold, {
          silk: hearts[(col + row * 2) % hearts.length] ?? silk.ivory,
          scale: 0.44,
        }),
      );
    }
  }
}

export default scene({ size: [1600, 1000], title: "Phulkari rug", duration: 1, loop: true }, () => [
  ...rugBody(X, Y, W, H, "#5e1a26", "#8a3a46", 7),
  // Border keylines: a gold selvedge stitch round the cloth and a thin ivory line round the field.
  shape({
    geometry: path.parse(`M${X + 10} ${Y + 10}H${X + W - 10}V${Y + H - 10}H${X + 10}z`),
    stroke: { paint: silk.gold.base, width: 3, dash: [9, 5] },
    opacity: 0.9,
  }),
  shape({
    geometry: path.parse(`M${X + 96} ${Y + 112}H${X + W - 96}V${Y + H - 112}H${X + 96}z`),
    stroke: { paint: silk.ivory.base, width: 2.4 },
    opacity: 0.8,
  }),
  satin({ patches, weave: { pitch: 4.2, float: 24, seed: 3 } }),
]);
