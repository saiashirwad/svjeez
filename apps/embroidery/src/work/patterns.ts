// oxlint-disable typescript/no-non-null-assertion -- ported geometry: indices are in range by construction
/**
 * Patterns for the embroidery studio, built from Dori's own pieces. Every patch uses Dori's `silk` objects, so the
 * lab can recolour them, and every pattern is laid out in card coordinates: the field inside the border runs
 * from about (70, 120) to (650, 630).
 */
import { band, baghLozenge, scalePatch, shiftPatch } from "./phulkari.ts";
import type { Patch, Pt, Silk } from "./phulkari.ts";
import {
  groundRow,
  leaf,
  marker,
  peafowl,
  peafowlLeft,
  peafowlLines,
  sideBand,
  silk,
  tree,
} from "./embroidery.ts";

export interface Pattern {
  readonly name: string;
  /** Large pieces, worked in the hero weave. */
  readonly hero: Array<Patch>;
  /** Small pieces, worked in the fine weave. */
  readonly fine: Array<Patch>;
  /** Stem-stitch lines: path data, where its origin sits, and its scale; in the deep tone of a silk (gold's if none), and a width (2.4 if none). */
  readonly lines?: ReadonlyArray<{ d: string; at: Pt; scale: number; silk?: Silk; width?: number }>;
}

const at = (ps: Array<Patch>, [x, y]: Pt, k = 1) =>
  ps.map((p) => shiftPatch(k === 1 ? p : scalePatch(p, k), [x, y]));
/** A patch turned upside down about the line y. */
const flipY = (p: Patch, y: number): Patch => ({
  ...p,
  rings: p.rings.map((r) => r.map(([px, py]) => [px, 2 * y - py] as Pt)),
  angle: -p.angle,
});
const polar = (c: Pt, r: number, deg: number): Pt => [
  c[0] + r * Math.cos((deg * Math.PI) / 180),
  c[1] + r * Math.sin((deg * Math.PI) / 180),
];

/** Two peafowl facing a flowering tree: the film's own scene. */
const peafowlPair = (): Pattern => {
  const foot: Pt = [360, 592];
  return {
    name: "Peafowl",
    hero: [
      ...at(peafowl(), [foot[0] - 122, foot[1]], 0.95),
      ...at(peafowlLeft(), [foot[0] + 122, foot[1]], 0.95),
      ...at(tree(), foot, 0.95),
    ],
    fine: at(groundRow(520, 20), [foot[0], foot[1] + 16]),
    lines: [
      { d: peafowlLines(), at: [foot[0] - 122, foot[1]], scale: 0.95 },
      { d: peafowlLines(true), at: [foot[0] + 122, foot[1]], scale: 0.95 },
    ],
  };
};

/** A bagh: the whole field darned in gold lozenges, each with a coloured heart. */
const garden = (): Pattern => {
  const hearts = [silk.magenta, silk.green, silk.saffron, silk.ivory];
  const fine: Array<Patch> = [];
  for (let row = 0, y = 142; y <= 612; row++, y += 33) {
    const off = row % 2 ? 29 : 0;
    for (let col = 0, x = 98 + off; x <= 624; col++, x += 58) {
      fine.push(
        ...baghLozenge([x, y], 50, 58, silk.gold, {
          silk: hearts[(col + row * 2) % hearts.length]!,
          scale: 0.44,
        }),
      );
    }
  }
  return { name: "Bagh", hero: [], fine };
};

/** A tall flowering tree between two saplings. */
const grove = (): Pattern => {
  const foot: Pt = [360, 600];
  return {
    name: "Tree",
    hero: [
      ...at(tree(), foot, 0.9),
      ...at(tree(), [foot[0] - 190, foot[1]], 0.55),
      ...at(tree(), [foot[0] + 190, foot[1]], 0.55),
    ],
    fine: at(groundRow(540, 20), [foot[0], foot[1] + 18]),
  };
};

/** An eight-petalled star: gold and saffron petals, green between, a ring of lozenges around. */
const star = (): Pattern => {
  const c: Pt = [360, 374];
  const petals = Array.from({ length: 8 }, (_, k) =>
    leaf(
      polar(c, 30, k * 45 - 90),
      polar(c, 150, k * 45 - 90),
      48,
      k % 2 ? silk.saffron : silk.gold,
      48,
    ),
  ).flat();
  const sprigs = Array.from({ length: 8 }, (_, k) =>
    leaf(polar(c, 44, k * 45 - 67.5), polar(c, 112, k * 45 - 67.5), 24, silk.green, 45),
  ).flat();
  const ring = Array.from({ length: 16 }, (_, k) =>
    baghLozenge(polar(c, 186, k * 22.5 - 90), 20, 24, k % 2 ? silk.magenta : silk.gold),
  ).flat();
  const corners = (
    [
      [118, 162],
      [602, 162],
      [118, 590],
      [602, 590],
    ] as Array<Pt>
  ).flatMap((p) => marker(p, 18));
  return {
    name: "Star",
    hero: [
      ...sprigs,
      ...petals,
      ...baghLozenge(c, 72, 72, silk.magenta, { silk: silk.ivory, scale: 0.46 }),
    ],
    fine: [...ring, ...corners],
  };
};

/** Three creepers across the cloth: a green stem, leaves in pairs, blossoms on each crest. */
const vines = (): Pattern => {
  const hero: Array<Patch> = [];
  const fine: Array<Patch> = [];
  const [x0, x1, amp, period] = [82, 638, 22, 139];
  [204, 374, 544].forEach((y, r) => {
    const phase = r % 2 ? Math.PI : 0;
    const yAt = (x: number) => y + amp * Math.sin(((x - x0) / period) * 2 * Math.PI + phase);
    const stem: Array<Pt> = Array.from({ length: 80 }, (_, i) => {
      const x = x0 + ((x1 - x0) * i) / 79;
      return [x, yAt(x)];
    });
    hero.push(...band(stem, [5], silk.green));
    for (let k = 0; k * (period / 2) + period / 4 <= x1 - x0; k++) {
      const x = x0 + period / 4 + k * (period / 2);
      const up = Math.sin(((x - x0) / period) * 2 * Math.PI + phase) < 0;
      const crest: Pt = [x, yAt(x) + (up ? -18 : 18)];
      fine.push(
        ...baghLozenge(crest, 30, 36, k % 2 ? silk.gold : silk.magenta, {
          silk: k % 2 ? silk.saffron : silk.ivory,
          scale: 0.46,
        }),
      );
    }
    for (let k = 0; k * (period / 2) <= x1 - x0 - 20; k++) {
      const x = x0 + 12 + k * (period / 2);
      const root: Pt = [x, yAt(x)];
      const l = leaf(root, [x + 22, root[1] - 34], 18, silk.green, 45);
      hero.push(...l, ...l.map((p) => flipY(p, root[1])));
    }
  });
  return { name: "Vines", hero, fine };
};

/** Dhoop chhaon, sun and shade: columns of triangles in turn, the side border worked across the whole field. */
const sunAndShade = (): Pattern => {
  const fine: Array<Patch> = [];
  const [w, step] = [36, 46];
  for (let i = 0, x = 96; x + w <= 656; i++, x += step) {
    const flip = i % 2 === 1;
    fine.push(
      ...sideBand(w, 40, 124, 624, flip).map((p) =>
        shiftPatch(p, [flip ? x + w * 0.72 : x, i % 2 ? 20 : 0]),
      ),
    );
  }
  return { name: "Sun & shade", hero: [], fine };
};

/** Buti: small motifs scattered on a half-drop grid, lozenge seeds and four-leaf flowers in turn. */
const scatter = (): Pattern => {
  const fine: Array<Patch> = [];
  const hero: Array<Patch> = [];
  for (let row = 0, y = 156; y <= 600; row++, y += 74) {
    const off = row % 2 ? 48 : 0;
    for (let col = 0, x = 112 + off; x <= 610; col++, x += 96) {
      if ((row + col) % 2 === 0) {
        fine.push(...marker([x, y], 22));
      } else {
        for (let k = 0; k < 4; k++) {
          hero.push(
            ...leaf(
              polar([x, y], 6, k * 90 + 45),
              polar([x, y], 30, k * 90 + 45),
              16,
              silk.green,
              45,
            ),
          );
        }
        fine.push(...baghLozenge([x, y], 16, 18, silk.magenta, undefined));
      }
    }
  }
  return { name: "Buti", hero, fine };
};

export const patterns = {
  peafowl: peafowlPair,
  bagh: garden,
  tree: grove,
  star,
  vines,
  sun: sunAndShade,
  buti: scatter,
} as const satisfies Record<string, () => Pattern>;
