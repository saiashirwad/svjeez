// A runner, 2400 x 700, not tiled: an indigo cloth worked in silk floats, with a row of eight-pointed star medallions
// (concentric star bands, each a ring of sectors whose floats alternate direction so it shimmers) between two saw-tooth
// borders. Reused from apps/embroidery/src/work: silk, baghLozenge, satin, shiftPatch; the stars and borders are new.
import { path, scene, shape } from "svjeez";
import { silk } from "../../../apps/embroidery/src/work/embroidery.ts";
import { baghLozenge, satin } from "../../../apps/embroidery/src/work/phulkari.ts";
import type { Patch, Pt, Silk } from "../../../apps/embroidery/src/work/phulkari.ts";
import { rugBody } from "./rug.ts";

const [X, Y, W, H] = [110, 14, 2180, 672];
const CY = Y + H / 2;

/** A 16-point star: tips at radius `r`, notches at `0.78 r`, tip k at angle k * 22.5 degrees. */
const star = (c: Pt, r: number): Array<Pt> =>
  Array.from({ length: 32 }, (_, i) => {
    const a = (i * Math.PI) / 16;
    const radius = i % 2 === 0 ? r : r * 0.78;

    return [c[0] + radius * Math.cos(a), c[1] + radius * Math.sin(a)] as Pt;
  });

/**
 * A medallion of concentric star bands: band k lies between the star of radius scale[k] r and that of scale[k+1] r
 * (the last is solid), cut into eight sectors that alternate float direction.
 */
const medallion = (c: Pt, r: number, bands: ReadonlyArray<readonly [Silk, number]>): Array<Patch> =>
  bands.flatMap(([silkOfBand, scale], k) => {
    const outer = star(c, r * scale);
    const next = bands[k + 1];
    const inner = next ? star(c, r * next[1]) : null;

    return Array.from({ length: 8 }, (_, s) => {
      const from = s * 4;
      const arc = Array.from({ length: 5 }, (_, i) => outer[(from + i) % 32] ?? c);
      const back = inner
        ? Array.from({ length: 5 }, (_, i) => inner[(from + 4 - i) % 32] ?? c)
        : [c];

      return {
        rings: [[...arc, ...back]],
        angle: s % 2 === 0 ? 20 + k * 15 : 110 + k * 15,
        silk: silkOfBand,
      };
    });
  });

const patches: Array<Patch> = [];
const bandsA = [
  [silk.saffron, 1],
  [silk.magenta, 0.8],
  [silk.ivory, 0.62],
  [silk.gold, 0.44],
  [silk.green, 0.26],
] as const;
const bandsB = [
  [silk.ivory, 1],
  [silk.green, 0.78],
  [silk.gold, 0.56],
  [silk.magenta, 0.34],
] as const;

const medallions = [
  [1200, 240, bandsA],
  [600, 195, bandsB],
  [1800, 195, bandsB],
] as const;

for (const [x, r, bands] of medallions) {
  patches.push(...medallion([x, CY], r, bands));
}

// Between and beyond the stars: a diamond of lozenges, with a gold ground of small lozenges filling what is left of the field.
for (const x of [330, 900, 1500, 2070]) {
  patches.push(
    ...medallion([x, CY], 74, [
      [silk.ivory, 1],
      [silk.magenta, 0.7],
      [silk.gold, 0.4],
    ]),
  );
}

const clear = [
  ...medallions.map(([mx, mr]) => [mx, mr + 34] as const),
  ...[330, 900, 1500, 2070].map((mx) => [mx, 110] as const),
];

for (let row = 0, y = Y + 124; y <= Y + H - 124; row++, y += 36) {
  for (let col = 0, x = X + 170 + (row % 2 ? 22 : 0); x <= X + W - 170; col++, x += 44) {
    if (clear.every(([mx, mr]) => Math.hypot(x - mx, y - CY) > mr)) {
      patches.push(
        ...baghLozenge([x, y], 30, 36, silk.gold, {
          silk: [silk.magenta, silk.green, silk.ivory][(col + row) % 3] ?? silk.ivory,
          scale: 0.42,
        }),
      );
    }
  }
}

// Saw-tooth borders along both long edges: triangles alternating up and down, in a rotation of three colours.
const teeth = [silk.saffron, silk.ivory, silk.magenta, silk.gold];

for (let i = 0, x = X + 120; x + 60 <= X + W - 120; i++, x += 60) {
  for (const [edge, dir] of [
    [Y + 46, 1],
    [Y + H - 46, -1],
  ] as const) {
    patches.push(
      {
        rings: [
          [
            [x, edge],
            [x + 60, edge],
            [x + 30, edge + dir * 44],
          ],
        ],
        angle: 90,
        silk: teeth[i % 4] ?? silk.gold,
      },
      {
        rings: [
          [
            [x + 30, edge + dir * 44],
            [x + 60, edge + dir * 44],
            [x + 60, edge],
          ],
        ],
        angle: 0,
        silk: teeth[(i + 2) % 4] ?? silk.gold,
      },
    );
  }
}

// End panels: three stacked lozenges at each short end.
for (const x of [X + 62, X + W - 62]) {
  for (const dy of [-110, 0, 110]) {
    patches.push(
      ...baghLozenge([x, CY + dy], 70, 86, silk.ivory, { silk: silk.saffron, scale: 0.45 }),
    );
  }
}

export default scene(
  { size: [2400, 700], title: "Star-medallion runner", duration: 1, loop: true },
  () => [
    ...rugBody(X, Y, W, H, "#1c2747", "#3b4a78", 11),
    shape({
      geometry: path.parse(`M${X + 10} ${Y + 10}H${X + W - 10}V${Y + H - 10}H${X + 10}z`),
      stroke: { paint: silk.ivory.base, width: 3, dash: [9, 5] },
      opacity: 0.85,
    }),
    shape({
      geometry: path.parse(
        `M${X + 150} ${Y + 104}H${X + W - 150}M${X + 150} ${Y + H - 104}H${X + W - 150}`,
      ),
      stroke: { paint: silk.gold.base, width: 2.4 },
      opacity: 0.85,
    }),
    satin({ patches, weave: { pitch: 4.2, float: 26, seed: 5 } }),
  ],
);
