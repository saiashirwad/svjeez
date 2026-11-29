// oxlint-disable typescript/no-non-null-assertion -- ring and list indices are in range by construction
import { random } from "svjeez";
import { SLOTS } from "./materials.ts";
import type { Slot } from "./materials.ts";
import type { Patch, Pt } from "./phulkari.ts";

/**
 * How a cloth grows old, as events: tea stains, creases from being folded, broken floats in the work, moth holes
 * and the darns that mend them, and threads working loose at the edge. A hand's seed places them all, so each card
 * ages in its own way. An event is born at an age and then stays: the page shows it by how far past its birth the
 * cloth is (`rate` is how fast it comes in, `grow` how much it spreads after), so a slider never draws them again.
 */
export interface Timing {
  /** The age it appears at: above 0 and up to 1. */
  readonly born: number;
  /** How fast it shows, in opacity per unit of age. */
  readonly rate: number;
  /** How much it spreads once born, as a share of its size per unit of age. */
  readonly grow: number;
}

export type Wear = Timing &
  (
    | {
        readonly kind: "stain";
        readonly outline: Array<Pt>;
        readonly rim: number;
        readonly strength: number;
      }
    | { readonly kind: "fold"; readonly segments: Array<Array<Pt>>; readonly strength: number }
    | {
        readonly kind: "worn";
        readonly haze: Array<Pt>;
        readonly gap: readonly [Pt, Pt];
        readonly ends: Array<readonly [Pt, Pt, Pt]>;
      }
    | {
        readonly kind: "hole";
        readonly outline: Array<Pt>;
        readonly halo: Array<Pt>;
        readonly fray: Array<readonly [Pt, Pt]>;
      }
    | {
        readonly kind: "darn";
        readonly box: Array<Pt>;
        readonly warp: Array<readonly [Pt, Pt]>;
        readonly weft: Array<readonly [Pt, Pt]>;
        readonly thread: Slot | "cotton";
      }
    | { readonly kind: "end"; readonly curve: readonly [Pt, Pt, Pt, Pt] }
  );

/** Whether a point lies in a patch (its rings filled even-odd). */
const within = (rings: Patch["rings"], [x, y]: Pt) => {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i]!;
      const [bx, by] = ring[j]!;
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
        inside = !inside;
      }
    }
  }
  return inside;
};

/** How far a point is from a patch's outline. */
const apart = (rings: Patch["rings"], [x, y]: Pt) => {
  let least = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j]!;
      const [bx, by] = ring[i]!;
      const [dx, dy] = [bx - ax, by - ay];
      const t = Math.max(
        0,
        Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)),
      );
      least = Math.min(least, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
  }
  return least;
};

/** A number from `low` to `high`, drawn from a random source. */
const between = (r: () => number, low: number, high: number) => low + r() * (high - low);

/** A point turned by an angle, in degrees, about a centre. */
const turn = ([x, y]: Pt, deg: number, [cx, cy]: Pt): Pt => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
};

/** The wear of one card at one hand: every event, in the order they are laid down. */
export const wearOf = (card: {
  /** The work, in card coordinates. */
  readonly patches: ReadonlyArray<Patch>;
  readonly size: readonly [number, number];
  readonly seed: number;
}): Array<Wear> => {
  const [width, height] = card.size;
  const rng = (part: string) => random(`heirloom-${card.seed}-${part}`);
  const out: Array<Wear> = [];

  // Tea: where hands hold a cloth (its lower edge and corners) and anywhere a cup is set down; the latest come last.
  const tea = rng("stains");
  for (let i = 0, n = 4 + Math.floor(tea() * 4); i < n; i++) {
    const held = tea() < 0.55;
    const at: Pt = held
      ? [
          tea() < 0.6
            ? tea() < 0.5
              ? between(tea, 10, 140)
              : between(tea, width - 140, width - 10)
            : between(tea, 40, width - 40),
          tea() < 0.8 ? height - 8 - tea() ** 2 * 110 : 8 + tea() ** 2 * 110,
        ]
      : [between(tea, 30, width - 30), between(tea, 30, height - 30)];
    const radius = held ? between(tea, 18, 44) : between(tea, 26, 62);
    const aspect = between(tea, 0.65, 1.4);
    const tilt = between(tea, 0, 180);
    // Two slow undulations make the blotch irregular; a little jitter keeps the tide-mark from being smooth.
    const [lobe, phase, bulge, twist] = [
      between(tea, 0.1, 0.26),
      between(tea, 0, 6.28),
      between(tea, 0.05, 0.17),
      between(tea, 0, 6.28),
    ];
    out.push({
      kind: "stain",
      outline: Array.from({ length: 16 }, (_, k) => {
        const theta = (k / 16) * Math.PI * 2;
        const rho =
          1 +
          lobe * Math.cos(2 * theta + phase) +
          bulge * Math.cos(3 * theta + twist) +
          between(tea, -0.05, 0.05);
        return turn(
          [
            at[0] + radius * Math.sqrt(aspect) * rho * Math.cos(theta),
            at[1] + (radius / Math.sqrt(aspect)) * rho * Math.sin(theta),
          ],
          tilt,
          at,
        );
      }),
      rim: between(tea, 1.6, 3.2),
      strength: between(tea, 0.55, 1),
      born: 0.08 + 0.82 * tea() ** 1.3,
      rate: between(tea, 6, 10),
      grow: between(tea, 0.2, 0.45),
    });
  }

  // Folds: stored in half, perhaps again, so the creases run along the halves and quarters, worn in stretches.
  const fold = rng("folds");
  for (const [along, at, strength] of [
    [0, width / 2, 1],
    [1, height / 2, 1],
    [0, width / 4, 0.55],
    [0, (width * 3) / 4, 0.55],
    [1, height / 4, 0.55],
    [1, (height * 3) / 4, 0.55],
  ] as const) {
    if (strength < 1 && fold() < 0.4) {
      continue;
    }
    const length = along === 0 ? height : width;
    const wander = between(fold, 0, 6.28);
    const segments: Array<Array<Pt>> = [];
    for (let t = between(fold, 0, 30); t < length;) {
      const stop = Math.min(length, t + between(fold, 40, 160));
      const line: Array<Pt> = [];
      for (let u = t; u < stop + 6; u += 12) {
        const off = at + 1.6 * Math.sin(u / 37 + wander);
        line.push(along === 0 ? [off, Math.min(u, stop)] : [Math.min(u, stop), off]);
      }
      segments.push(line);
      t = stop + between(fold, 4, 34);
    }
    out.push({
      kind: "fold",
      segments,
      strength,
      born: between(fold, 0.05, 0.18),
      rate: between(fold, 1.2, 1.8),
      grow: 0,
    });
  }

  // Thread wear: floats break where the work stands proud, along the border and in the big pieces.
  const worn = rng("worn");
  const pieces = card.patches
    .map((patch) => {
      const xs = patch.rings.flat().map((p) => p[0]);
      const ys = patch.rings.flat().map((p) => p[1]);
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
      const edge = Math.min(box[0], box[1], width - box[2], height - box[3]);
      const area = (box[2] - box[0]) * (box[3] - box[1]);
      return { patch, box, weight: area * (edge < 120 ? 2.2 : 1) };
    })
    .filter((piece) => piece.weight > 0);
  const total = pieces.reduce((n, piece) => n + piece.weight, 0);
  for (let i = 0, n = 10 + Math.floor(worn() * 7); i < n && total > 0; i++) {
    let pick = worn() * total;
    const piece = pieces.find((p) => (pick -= p.weight) <= 0) ?? pieces[0]!;
    const { box, patch } = piece;
    let at: Pt | undefined;
    for (let k = 0; k < 40 && !at; k++) {
      const p: Pt = [between(worn, box[0], box[2]), between(worn, box[1], box[3])];
      at = within(patch.rings, p) ? p : undefined;
    }
    if (at) {
      const deg = patch.angle + between(worn, -8, 8);
      const half = between(worn, 4, 10);
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      const ends: Array<readonly [Pt, Pt, Pt]> = [];
      for (const side of [-1, 1]) {
        const root: Pt = [at[0] + side * half * c, at[1] + side * half * s];
        for (let k = 0, m = 1 + Math.floor(worn() * 3); k < m; k++) {
          const [reach, drift] = [between(worn, 3, 9), between(worn, -3, 3)];
          ends.push([
            root,
            [
              root[0] + side * reach * 0.5 * c - drift * 0.4 * s,
              root[1] + side * reach * 0.5 * s + drift * 0.4 * c,
            ],
            [root[0] + side * reach * c - drift * s, root[1] + side * reach * s + drift * c],
          ]);
        }
      }
      const [rx, ry] = [half * between(worn, 1.5, 2.4), between(worn, 3, 6)];
      out.push({
        kind: "worn",
        haze: Array.from({ length: 10 }, (_, k) => {
          const theta = (k / 10) * Math.PI * 2;
          return turn([at[0] + rx * Math.cos(theta), at[1] + ry * Math.sin(theta)], deg, at);
        }),
        gap: [
          [at[0] - half * c, at[1] - half * s],
          [at[0] + half * c, at[1] + half * s],
        ],
        ends,
        born: between(worn, 0.45, 0.95),
        rate: between(worn, 5, 9),
        grow: 0,
      });
    }
  }

  // Moths: small holes in the bare cloth, late; some are darned a little after.
  const moth = rng("moths");
  const holes: Array<{ at: Pt; radius: number }> = [];
  for (
    let tries = 0, want = 3 + Math.floor(moth() * 4);
    tries < 400 && holes.length < want;
    tries++
  ) {
    const at: Pt = [between(moth, 24, width - 24), between(moth, 24, height - 24)];
    const radius = between(moth, 2.6, 6);
    const clear = card.patches.every(
      (patch) => !within(patch.rings, at) && apart(patch.rings, at) > radius * 1.8 + 6,
    );
    if (clear && holes.every((h) => Math.hypot(h.at[0] - at[0], h.at[1] - at[1]) > 40)) {
      holes.push({ at, radius });
    }
  }
  const darns: Array<Wear> = [];
  for (const { at, radius } of holes) {
    const born = between(moth, 0.62, 0.92);
    const wobble = Array.from({ length: 9 }, () => between(moth, 0.75, 1.25));
    out.push({
      kind: "hole",
      outline: wobble.map((w, k) => {
        const theta = (k / 9) * Math.PI * 2;
        return [at[0] + radius * w * Math.cos(theta), at[1] + radius * w * Math.sin(theta)];
      }),
      halo: wobble.map((w, k) => {
        const theta = (k / 9) * Math.PI * 2;
        return [
          at[0] + radius * 1.4 * w * Math.cos(theta),
          at[1] + radius * 1.4 * w * Math.sin(theta),
        ];
      }),
      fray: Array.from({ length: 12 }, (_, k) => {
        const theta = (k / 12) * Math.PI * 2 + between(moth, -0.2, 0.2);
        const [inner, outer] = [
          radius * between(moth, 1, 1.2),
          radius * between(moth, 1.5, 2.1) + 2,
        ];
        return [
          [at[0] + inner * Math.cos(theta), at[1] + inner * Math.sin(theta)],
          [
            at[0] + outer * Math.cos(theta + between(moth, -0.2, 0.2)),
            at[1] + outer * Math.sin(theta + between(moth, -0.2, 0.2)),
          ],
        ] as const;
      }),
      born,
      rate: between(moth, 6, 10),
      grow: between(moth, 0.3, 0.6),
    });
    if (moth() < 0.5 && born < 0.9) {
      // A darn: warp laid over the hole, weft woven in and out, in a thread that doesn't quite match.
      const deg = between(moth, -12, 12);
      const [half, mend] = [radius * 1.5 + 3.5, moth()];
      const pitch = 2;
      const place = (x: number, y: number): Pt => turn([at[0] + x, at[1] + y], deg, at);
      const cols = Math.floor((half * 2) / pitch);
      darns.push({
        kind: "darn",
        box: [place(-half, -half), place(half, -half), place(half, half), place(-half, half)],
        warp: Array.from(
          { length: cols + 1 },
          (_, k) => [place(-half + k * pitch, -half), place(-half + k * pitch, half)] as const,
        ),
        weft: Array.from({ length: cols }, (_, row) =>
          Array.from({ length: cols }, (_, k) =>
            (row + k) % 2 === 0
              ? [
                  [
                    place(-half + k * pitch, -half + (row + 0.5) * pitch),
                    place(-half + (k + 1) * pitch, -half + (row + 0.5) * pitch),
                  ] as const,
                ]
              : [],
          ).flat(),
        ).flat(),
        thread: mend < 0.3 ? "cotton" : SLOTS[Math.floor(((mend - 0.3) / 0.7) * SLOTS.length)]!,
        born: Math.min(1, born + between(moth, 0.04, 0.14)),
        rate: between(moth, 6, 10),
        grow: 0,
      });
    }
  }
  out.push(...darns);

  // Edge: threads of the pinked edge working loose one by one, more at the corners.
  const edge = rng("edge");
  const around = 2 * (width + height);
  for (let i = 0, n = 14 + Math.floor(edge() * 11); i < n; i++) {
    let s = edge() * around;
    if (edge() < 0.4) {
      s = Math.round(s / (around / 4)) * (around / 4) + (edge() < 0.5 ? -1 : 1) * edge() ** 2 * 90;
    }
    s = ((s % around) + around) % around;
    const [x, y, tx, ty, nx, ny] =
      s < width
        ? ([s, 0, 1, 0, 0, 1] as const)
        : s < width + height
          ? ([width, s - width, 0, 1, -1, 0] as const)
          : s < 2 * width + height
            ? ([width - (s - width - height), height, -1, 0, 0, -1] as const)
            : ([0, height - (s - 2 * width - height), 0, -1, 1, 0] as const);
    const length = between(edge, 7, 24);
    const lean = () => between(edge, -5, 5);
    const at = (along: number, drift: number): Pt => [
      x + nx * (1.5 + along * length) + tx * drift,
      y + ny * (1.5 + along * length) + ty * drift,
    ];
    out.push({
      kind: "end",
      curve: [at(0, 0), at(0.35, lean()), at(0.7, lean()), at(1, lean())],
      born: between(edge, 0.15, 0.98),
      rate: between(edge, 8, 14),
      grow: between(edge, 0, 0.3),
    });
  }
  return out;
};
