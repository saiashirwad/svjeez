// oxlint-disable typescript/no-non-null-assertion -- pixel and label grids are indexed in range by construction
/**
 * A picture worked into a pattern: its colours are quantised to a few silks, what lies outside its subject (where a
 * mask says so; subjectOf finds one from the picture's border) is left as bare cloth, each region of colour becomes a patch (a large one split by the way its shading runs, so it shimmers), and the
 * strong edges in the picture become stem-stitch lines.
 */
import { contours } from "d3-contour";
import { silk } from "./embroidery.ts";
import { SLOTS } from "./materials.ts";
import type { Pattern } from "./patterns.ts";
import type { Patch, Pt } from "./phulkari.ts";

/** What a decoded picture is: RGBA, row by row. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** The longest side the caller should downscale a picture to. */
export const LONG_SIDE = 240;

/** How many colours k-means starts with, so a small one is not missed. */
const COLOURS = 8;
/** At most this many colours are kept, once close ones are merged: one for each silk. */
const KEPT = 5;
/** Colours closer than this in OKLab are one colour, while there are no more than KEPT. */
const MERGE = 0.07;
/** A photograph is worked in at most this many colours, so its soft steps of value stay few and soft. */
const PHOTO_COLOURS = 4;
/** The smallest region kept, as a share of the subject; smaller ones join their largest neighbour. */
const MIN_AREA = 0.0008;
/** At most this many regions are worked; a busier picture loses its smallest first. */
const MAX_REGIONS = 90;
/** Regions at least this share of the subject go in the hero weave. */
const HERO_AREA = 0.012;
/** Regions at least this share of the subject are split where the flow of their shading really turns. */
const SPLIT_AREA = 0.05;
/** A region whose flow is less coherent than this (0 turns every way, 1 runs one way) is split. */
const TURNS = 0.1;
/** A region whose flow is weaker than this per pixel has none, and takes the picture's. */
const FLAT = 4e-5;
/** How far a simplified outline or line may stray from the traced one, in pixels. */
const EPSILON = 0.8;
/** An edge is a line where the luminance changes by this much per pixel, or by less where it joins a stronger one. */
const EDGE_HIGH = 0.035;
const EDGE_LOW = 0.02;
/** The shortest line kept, in pixels, how many lines, and how thick they are drawn on the card. */
const MIN_LINE = 14;
const MAX_LINES = 40;
const LINE_WIDTH = 1.4;
/** A picture is a flat graphic if this share of it is in its eight commonest colours (in 16 bands of each channel). */
const FLAT_SHARE = 0.85;
/** A graphic's colour is common if it is this share of the picture, and a different colour if it is this far in OKLab from the rest. */
const COMMON = 0.015;
const APART = 0.1;
/** A pixel is a graphic's colour, and not the softened edge of two, if it is this near in OKLab. */
const TRUE = 0.06;
/** The reach of the colour smoothing, in pixels, and how different a colour may be, in 0 to 255, to still be averaged in. */
const RADIUS = 2;
const RANGE = 30;
/** The field of the card inside its border. */
const FIELD = { x0: 70, y0: 120, x1: 650, y1: 630 };

type Lab = readonly [number, number, number];

const linear = (c: number) =>
  c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4;

const oklab = (r: number, g: number, b: number): Lab => {
  const [R, G, B] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const distance = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A small deterministic random source. */
const random = (seed: number) => {
  let s = seed;
  return () => {
    s = (s + 1_831_565_813) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};

/** Each silk's colour in OKLab, in slot order. */
const SILKS = SLOTS.map((slot) => {
  const hex = Number.parseInt(silk[slot].base.slice(1), 16);
  return oklab(hex >> 16, (hex >> 8) & 255, hex & 255);
});

/** Each pixel averaged with those around it, weighted by how near they are and how alike in colour. */
const bilateral = (rgb: Float32Array, width: number, height: number) => {
  const out = new Float32Array(rgb.length);
  // How alike two colours must be to count, by their squared distance in steps of 128.
  const alike = Float32Array.from({ length: 1600 }, (_, k) =>
    Math.exp(-(k * 128) / (2 * RANGE * RANGE)),
  );
  const near = Float32Array.from({ length: (2 * RADIUS + 1) ** 2 }, (_, k) =>
    Math.exp(
      -(((k % (2 * RADIUS + 1)) - RADIUS) ** 2 + (Math.floor(k / (2 * RADIUS + 1)) - RADIUS) ** 2) /
        (2 * RADIUS),
    ),
  );
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = 3 * (y * width + x);
      const sum = [0, 0, 0];
      let total = 0;
      for (let k = 0; k < near.length; k++) {
        const q =
          3 *
          (Math.min(height - 1, Math.max(0, y + Math.floor(k / (2 * RADIUS + 1)) - RADIUS)) *
            width +
            Math.min(width - 1, Math.max(0, x + (k % (2 * RADIUS + 1)) - RADIUS)));
        const d =
          (rgb[q]! - rgb[p]!) ** 2 +
          (rgb[q + 1]! - rgb[p + 1]!) ** 2 +
          (rgb[q + 2]! - rgb[p + 2]!) ** 2;
        const w = near[k]! * alike[Math.min(1599, d >> 7)]!;
        sum[0]! += w * rgb[q]!;
        sum[1]! += w * rgb[q + 1]!;
        sum[2]! += w * rgb[q + 2]!;
        total += w;
      }
      out.set([sum[0]! / total, sum[1]! / total, sum[2]! / total], p);
    }
  }
  return out;
};

/**
 * K-means in OKLab from a seeded k-means++ start, over the pixels of the subject if it is known. Colours that end up
 * close are merged, so a flat shape is one colour, and each pixel takes the nearest of what is left. Also gives each
 * pixel's lightness.
 */
const quantise = ({ width, height, data }: Pixels, subject: ArrayLike<number> | undefined) => {
  const n = width * height;
  const rgb = Float32Array.from({ length: 3 * n }, (_, k) => {
    // Transparent pixels are white paper.
    const a = data[4 * Math.floor(k / 3) + 3]! / 255;
    return data[k + Math.floor(k / 3)]! * a + 255 * (1 - a);
  });
  const pool = Int32Array.from({ length: n }, (_, i) => i).filter(
    (i) => !subject || subject[i]! > 0.5,
  );

  // A flat graphic (a logo, an icon) is a few colours and little else; a photograph is a smear of them.
  const buckets = new Map<number, { count: number; sum: Array<number> }>();
  for (const i of pool) {
    const key = ((rgb[3 * i]! >> 4) << 8) | ((rgb[3 * i + 1]! >> 4) << 4) | (rgb[3 * i + 2]! >> 4);
    const bucket = buckets.get(key) ?? { count: 0, sum: [0, 0, 0] };
    bucket.count++;
    for (let c = 0; c < 3; c++) {
      bucket.sum[c]! += rgb[3 * i + c]!;
    }
    buckets.set(key, bucket);
  }
  const common = [...buckets.values()].sort((a, b) => b.count - a.count);
  const flat = common.slice(0, 8).reduce((sum, b) => sum + b.count, 0) >= pool.length * FLAT_SHARE;

  // A photograph's colour is smoothed but not its edges, so its flat areas come out calm and its regions large.
  const smoothed = flat ? rgb : bilateral(bilateral(rgb, width, height), width, height);
  const lab = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    lab.set(oklab(smoothed[3 * i]!, smoothed[3 * i + 1]!, smoothed[3 * i + 2]!), 3 * i);
  }
  const at = (i: number): Lab => [lab[3 * i]!, lab[3 * i + 1]!, lab[3 * i + 2]!];
  const nearest = (centres: ReadonlyArray<Lab>) => {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      let [best, bd] = [0, Infinity];
      for (let c = 0; c < centres.length; c++) {
        const k = centres[c]!;
        const d =
          (lab[3 * i]! - k[0]) ** 2 + (lab[3 * i + 1]! - k[1]) ** 2 + (lab[3 * i + 2]! - k[2]) ** 2;
        if (d < bd) {
          [best, bd] = [c, d];
        }
      }
      out[i] = best;
    }
    return out;
  };

  /** The colours of a photograph: k-means, and those that end up close merged. */
  const photographic = (): Array<Lab> => {
    const rng = random(7);
    let centres: Array<Lab> = [];
    const near = new Float64Array(pool.length).fill(Infinity);
    for (let pick = Math.floor(rng() * pool.length); centres.length < COLOURS;) {
      const from = at(pool[pick]!);
      centres.push(from);
      let total = 0;
      for (let j = 0; j < pool.length; j++) {
        near[j] = Math.min(near[j]!, distance(at(pool[j]!), from) ** 2);
        total += near[j]!;
      }
      if (total === 0) {
        break;
      }
      let left = rng() * total;
      for (pick = 0; pick < pool.length - 1 && (left -= near[pick]!) > 0; pick++) {
        // Walk on until the draw is spent.
      }
    }
    for (let round = 0; round < 10; round++) {
      const labels = nearest(centres);
      const sums = centres.map(() => [0, 0, 0, 0]);
      for (const i of pool) {
        const s = sums[labels[i]!]!;
        s[0]! += lab[3 * i]!;
        s[1]! += lab[3 * i + 1]!;
        s[2]! += lab[3 * i + 2]!;
        s[3]!++;
      }
      centres = centres.map((was, c) => {
        const [l, a, b, count] = sums[c]!;
        return count! > 0 ? [l! / count!, a! / count!, b! / count!] : was;
      });
    }

    const kept = nearest(centres);
    const weight = centres.map(() => 0);
    for (const i of pool) {
      weight[kept[i]!]!++;
    }
    const merged = centres.map((c, i) => ({ c, w: weight[i]! })).filter((x) => x.w > 0);
    for (;;) {
      let [bi, bj, bd] = [0, 0, Infinity];
      for (let i = 0; i < merged.length; i++) {
        for (let j = i + 1; j < merged.length; j++) {
          const d = distance(merged[i]!.c, merged[j]!.c);
          if (d < bd) {
            [bi, bj, bd] = [i, j, d];
          }
        }
      }
      if (bd >= MERGE && merged.length <= PHOTO_COLOURS) {
        break;
      }
      const [a, b] = [merged[bi]!, merged[bj]!];
      const w = a.w + b.w;
      const mix = (k: 0 | 1 | 2) => (a.c[k] * a.w + b.c[k] * b.w) / w;
      merged[bi] = { c: [mix(0), mix(1), mix(2)], w };
      merged.splice(bj, 1);
    }
    return merged.map((m) => m.c);
  };

  /** The colours of a graphic: the common ones that differ, however many there are, up to one for each silk. */
  const graphic = (): Array<Lab> => {
    const chosen: Array<Lab> = [];
    for (const { count, sum } of common) {
      const c = oklab(sum[0]! / count, sum[1]! / count, sum[2]! / count);
      if (
        count >= pool.length * COMMON &&
        chosen.length < KEPT &&
        chosen.every((o) => distance(o, c) >= APART)
      ) {
        chosen.push(c);
      }
    }
    return chosen;
  };

  const palette = flat ? graphic() : photographic();
  const labels = nearest(palette);
  if (flat) {
    // A pixel that is none of the colours is an edge, softened: it belongs to whichever colour lies around it.
    let sure = Uint8Array.from(labels, (l, i) =>
      (subject && subject[i]! <= 0.5) || distance(at(i), palette[l]!) > TRUE ? 0 : 1,
    );
    for (let pass = 0; pass < 4; pass++) {
      const next = Uint8Array.from(sure);
      for (let i = 0; i < n; i++) {
        if (!sure[i] && (!subject || subject[i]! > 0.5)) {
          const votes = new Array<number>(palette.length).fill(0);
          const [x, y] = [i % width, Math.floor(i / width)];
          for (let dy = -3; dy <= 3; dy++) {
            for (let dx = -3; dx <= 3; dx++) {
              const q = (y + dy) * width + x + dx;
              if (x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height && sure[q]) {
                votes[labels[q]!]!++;
              }
            }
          }
          if (Math.max(...votes) > 0) {
            labels[i] = votes.indexOf(Math.max(...votes));
            next[i] = 1;
          }
        }
      }
      sure = next;
    }
  }
  // Outside the subject is one more label, past the palette: the bare cloth.
  if (subject) {
    labels.forEach((_, i) => {
      if (subject[i]! <= 0.5) {
        labels[i] = palette.length;
      }
    });
  }
  return {
    palette,
    labels,
    flat,
    lightness: Float32Array.from({ length: n }, (_, i) => lab[3 * i]!),
  };
};

/** Each value averaged with those within `r` pixels, in each direction. */
const smooth = (v: Float32Array, width: number, height: number, r: number) => {
  const pass = (
    from: Float32Array,
    step: number,
    length: number,
    lines: number,
    lineStep: number,
  ) => {
    const out = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      for (let k = 0; k < length; k++) {
        let [sum, count] = [0, 0];
        for (let d = Math.max(0, k - r); d <= Math.min(length - 1, k + r); d++) {
          sum += from[line * lineStep + d * step]!;
          count++;
        }
        out[line * lineStep + k * step] = sum / count;
      }
    }
    return out;
  };
  return pass(pass(v, 1, width, height, width), width, height, width, 1);
};

/** The luminance change per pixel across each pixel, as the lightness's gradient. */
const gradient = (lightness: Float32Array, width: number, height: number) => {
  const gx = new Float32Array(lightness.length);
  const gy = new Float32Array(lightness.length);
  const L = (x: number, y: number) =>
    lightness[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]!;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      gx[y * width + x] =
        (L(x + 1, y - 1) +
          2 * L(x + 1, y) +
          L(x + 1, y + 1) -
          L(x - 1, y - 1) -
          2 * L(x - 1, y) -
          L(x - 1, y + 1)) /
        8;
      gy[y * width + x] =
        (L(x - 1, y + 1) +
          2 * L(x, y + 1) +
          L(x + 1, y + 1) -
          L(x - 1, y - 1) -
          2 * L(x, y - 1) -
          L(x + 1, y - 1)) /
        8;
    }
  }
  return { gx, gy };
};

/** Each pixel takes the commonest label in its 3x3 neighbourhood; a tie keeps its own. */
const mode = (labels: Uint8Array, width: number, height: number) => {
  const out = new Uint8Array(labels.length);
  const seen = new Uint8Array(256);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      seen.fill(0);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [
            Math.min(width - 1, Math.max(0, x + dx)),
            Math.min(height - 1, Math.max(0, y + dy)),
          ];
          seen[labels[ny * width + nx]!]!++;
        }
      }
      let best = labels[y * width + x]!;
      for (let l = 0; l < 256; l++) {
        if (seen[l]! > seen[best]!) {
          best = l;
        }
      }
      out[y * width + x] = best;
    }
  }
  return out;
};

/** The connected regions (edge to edge) of equal label: each pixel's region, and each region's label and area. */
const regionsOf = (labels: Uint8Array, width: number, height: number) => {
  const id = new Int32Array(labels.length).fill(-1);
  const label: Array<number> = [];
  const area: Array<number> = [];
  const stack: Array<number> = [];
  let r = 0;
  const visit = (q: number) => {
    if (id[q]! < 0 && labels[q] === label[r]) {
      id[q] = r;
      stack.push(q);
    }
  };
  for (let start = 0; start < labels.length; start++) {
    if (id[start]! >= 0) {
      continue;
    }
    r = label.length;
    label.push(labels[start]!);
    area.push(0);
    id[start] = r;
    for (stack.push(start); stack.length > 0;) {
      const p = stack.pop()!;
      area[r]!++;
      const x = p % width;
      if (x > 0) {
        visit(p - 1);
      }
      if (x < width - 1) {
        visit(p + 1);
      }
      if (p >= width) {
        visit(p - width);
      }
      if (p + width < labels.length) {
        visit(p + width);
      }
    }
  }
  return { id, label, area };
};

/** Regions smaller than `min` join the label of their largest neighbour. */
const absorb = (labels: Uint8Array, width: number, height: number, min: number) => {
  for (let pass = 0; pass < 8; pass++) {
    const { id, label, area } = regionsOf(labels, width, height);
    const into = new Map<number, number>();
    const bigger = (a: number, b: number) => area[b]! > area[a]! || (area[b] === area[a] && b > a);
    for (let p = 0; p < labels.length; p++) {
      for (const q of [p % width < width - 1 && p + 1, p + width < labels.length && p + width]) {
        if (q !== false && id[p] !== id[q]) {
          for (const [a, b] of [
            [id[p]!, id[q]!],
            [id[q]!, id[p]!],
          ] as const) {
            if (area[a]! < min && bigger(a, b) && (!into.has(a) || bigger(into.get(a)!, b))) {
              into.set(a, b);
            }
          }
        }
      }
    }
    if (into.size === 0) {
      return;
    }
    for (let p = 0; p < labels.length; p++) {
      const to = into.get(id[p]!);
      if (to !== undefined) {
        labels[p] = label[to]!;
      }
    }
  }
};

/** Which silk slot each colour is worked in: the one-silk-apiece assignment that sits nearest the colours. */
const slotsNearest = (colours: ReadonlyArray<Lab>) => {
  let best = Infinity;
  let picked: Array<number> = [];
  const go = (used: Array<number>, cost: number) => {
    if (cost >= best) {
      return;
    }
    if (used.length === colours.length) {
      [best, picked] = [cost, used];
      return;
    }
    SILKS.forEach((ref, k) => {
      if (!used.includes(k)) {
        go([...used, k], cost + distance(colours[used.length]!, ref));
      }
    });
  };
  go([], 0);
  return picked.map((k) => SLOTS[k]!);
};

/** The silks from darkest to lightest. */
const BY_LIGHT = SILKS.map((_, k) => k).sort((a, b) => SILKS[a]![0] - SILKS[b]![0]);

const hueOf = (c: Lab) => Math.atan2(c[2], c[1]);
const chromaOf = (c: Lab) => Math.hypot(c[1], c[2]);
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/**
 * Which silk slot each colour is worked in: the colours keep their order of lightness among the silks, so soft steps
 * of value stay soft steps, and of the ways to do that the one that sits nearest wins. Lightness is compared in
 * proportion, each against its own range (a dark photograph is still stitched from the same silks), and hue counts as
 * much as a colour has of it, so a dark brown is not a green.
 */
const slotsFor = (colours: ReadonlyArray<Lab>) => {
  const dark = colours.map((_, i) => i).sort((a, b) => colours[a]![0] - colours[b]![0]);
  const [silkLow, silkHigh] = [SILKS[BY_LIGHT[0]!]![0], SILKS[BY_LIGHT.at(-1)!]![0]];
  const [low, high] = [colours[dark[0]!]![0], colours[dark.at(-1)!]![0]];
  let best = Infinity;
  let picked: Array<number> = [];
  for (let set = 0; set < 1 << SILKS.length; set++) {
    const silks = BY_LIGHT.filter((_, k) => (set >> k) & 1);
    if (silks.length === colours.length) {
      const cost = silks.reduce((sum, s, k) => {
        const [c, ref] = [colours[dark[k]!]!, SILKS[s]!];
        const value = (c[0] - low) / (high - low || 1) - (ref[0] - silkLow) / (silkHigh - silkLow);
        return (
          sum +
          Math.abs(value) +
          1.5 * Math.min(1, chromaOf(c) / 0.05) * (turn(hueOf(c), hueOf(ref)) / Math.PI)
        );
      }, 0);
      if (cost < best) {
        [best, picked] = [cost, silks];
      }
    }
  }
  const out = new Array<(typeof SLOTS)[number]>(colours.length);
  dark.forEach((c, k) => {
    out[c] = SLOTS[picked[k]!]!;
  });
  return out;
};

/** Douglas-Peucker on an open run of points. */
const simplifyRun = (pts: ReadonlyArray<Pt>, eps: number): Array<Pt> => {
  const [a, b] = [pts[0]!, pts.at(-1)!];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let [at, far] = [0, 0];
  for (let i = 1; i < pts.length - 1; i++) {
    const d =
      Math.abs((b[0] - a[0]) * (a[1] - pts[i]![1]) - (a[0] - pts[i]![0]) * (b[1] - a[1])) / len;
    if (d > far) {
      [at, far] = [i, d];
    }
  }
  return far <= eps
    ? [a, b]
    : [...simplifyRun(pts.slice(0, at + 1), eps).slice(0, -1), ...simplifyRun(pts.slice(at), eps)];
};

/** Douglas-Peucker on a closed ring, anchored at its first point and the one farthest from it. */
const simplify = (ring: ReadonlyArray<Pt>, eps: number): Array<Pt> => {
  let far = 0;
  ring.forEach((p, i) => {
    if (
      Math.hypot(p[0] - ring[0]![0], p[1] - ring[0]![1]) >
      Math.hypot(ring[far]![0] - ring[0]![0], ring[far]![1] - ring[0]![1])
    ) {
      far = i;
    }
  });
  return [
    ...simplifyRun(ring.slice(0, far + 1), eps).slice(0, -1),
    ...simplifyRun([...ring.slice(far), ring[0]!], eps).slice(0, -1),
  ];
};

/** The direction a region's floats run, given its mean structure tensor: along the shading, across its gradient. */
const along = (a: number, b: number, c: number) =>
  (((0.5 * Math.atan2(2 * b, a - c) + Math.PI / 2) * 180) / Math.PI + 180) % 180;

/** A ring's corners cut once: each side's quarter points, in place of its ends. */
const cut = (ring: ReadonlyArray<Pt>): Array<Pt> =>
  ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    return [
      [0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]] as Pt,
      [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]] as Pt,
    ];
  });

/** A closed ring with its corners cut twice, so it flows instead of stepping. */
const rounded = (ring: ReadonlyArray<Pt>) => cut(cut(ring));

/** The area a ring encloses, in pixels squared. */
const areaOf = (ring: ReadonlyArray<Pt>) =>
  Math.abs(
    ring.reduce(
      (sum, [x, y], i) =>
        sum + x * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * y,
      0,
    ),
  ) / 2;

/** The length of a polyline. */
const lengthOf = (line: ReadonlyArray<Pt>) =>
  line.reduce(
    (sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1])),
    0,
  );

/**
 * The picture's strong edges, thinned to one pixel and followed into polylines: where the lightness changes sharply,
 * kept where it is above `EDGE_HIGH`, or above `EDGE_LOW` and joined to such an edge. Only edges by worked colour
 * are kept; the rest would be stitched on bare cloth.
 */
const edgesOf = (
  lightness: Float32Array,
  width: number,
  height: number,
  worked: (p: number) => boolean,
  eps: number,
) => {
  const n = width * height;
  const { gx, gy } = gradient(smooth(lightness, width, height, 1), width, height);
  const mag = Float32Array.from({ length: n }, (_, i) => Math.hypot(gx[i]!, gy[i]!));
  const edge = new Uint8Array(n);
  const stack: Array<number> = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      const [dx, dy] = [Math.round(gx[p]! / (mag[p]! || 1)), Math.round(gy[p]! / (mag[p]! || 1))];
      if (
        mag[p]! >= EDGE_LOW &&
        mag[p]! > mag[p - dy * width - dx]! &&
        mag[p]! >= mag[p + dy * width + dx]!
      ) {
        edge[p] = mag[p]! >= EDGE_HIGH ? 2 : 1;
        if (edge[p] === 2) {
          stack.push(p);
        }
      }
    }
  }
  while (stack.length > 0) {
    const p = stack.pop()!;
    for (const q of [
      p - 1,
      p + 1,
      p - width,
      p + width,
      p - width - 1,
      p - width + 1,
      p + width - 1,
      p + width + 1,
    ]) {
      if (edge[q] === 1) {
        edge[q] = 2;
        stack.push(q);
      }
    }
  }

  const kept = Uint8Array.from(edge, (e, p) => (e === 2 && worked(p) ? 1 : 0));
  const strong = (p: number) => kept[p] === 1;
  const around = (p: number) =>
    [
      p + 1,
      p + width,
      p - 1,
      p - width,
      p + width + 1,
      p + width - 1,
      p - width + 1,
      p - width - 1,
    ].filter((q) => q >= 0 && q < n && Math.abs((q % width) - (p % width)) <= 1 && strong(q));
  const seen = new Uint8Array(n);
  const lines: Array<Array<Pt>> = [];
  const starts = [...Array(n).keys()].filter(strong);
  // Ends of lines first, so a line is followed from one end to the other; what is left is loops.
  for (const p0 of [...starts.filter((p) => around(p).length === 1), ...starts]) {
    if (seen[p0]) {
      continue;
    }
    const line: Array<Pt> = [];
    for (let p: number | undefined = p0; p !== undefined;) {
      seen[p] = 1;
      line.push([(p % width) + 0.5, Math.floor(p / width) + 0.5]);
      p = around(p).find((q) => !seen[q]);
    }
    const simple = simplifyRun(line, eps);
    if (lengthOf(simple) >= MIN_LINE) {
      lines.push(simple);
    }
  }
  return lines.sort((a, b) => lengthOf(b) - lengthOf(a)).slice(0, MAX_LINES);
};

/** A picture, downscaled to about `LONG_SIDE` pixels, as a pattern of patches and lines inside the card's field. */
export const fromImage = (pixels: Pixels, mask?: ArrayLike<number>): Pattern => {
  const { width, height } = pixels;
  const n = width * height;
  const inside = mask?.length === n ? Array.from(mask).filter((v) => v > 0.5).length : 0;
  const subject = inside > 0 ? mask : undefined;
  const { palette, labels: first, lightness, flat } = quantise(pixels, subject);
  // What the budget of regions, lines and detail is measured against: the subject, or the whole picture.
  const base = subject ? inside : n;
  const eps = EPSILON * Math.max(0.5, Math.sqrt(base / n));

  // Outside the subject, if it is known, is bare cloth: the label past the palette.
  const ground = palette.length;
  // A graphic's colours go to the silks they are nearest; a photograph's keep their order of lightness.
  const slots = (flat ? slotsNearest : slotsFor)(palette.filter((_, c) => c !== ground));
  const slotOf = new Map(
    palette.flatMap((_, c) => (c === ground ? [] : [c])).map((c, k) => [c, slots[k]!]),
  );

  const labels = mode(first, width, height);
  absorb(labels, width, height, Math.ceil(base * MIN_AREA));

  // The flow of a photograph's shading: where it runs, the floats run along it. The structure tensor of the lightness,
  // blurred heavily, so it follows the form and not the noise. A graphic has none.
  const tensor = (f: (g: { gx: Float32Array; gy: Float32Array }) => Float32Array) =>
    smooth(
      smooth(f(gradient(smooth(lightness, width, height, 2), width, height)), width, height, 5),
      width,
      height,
      5,
    );
  const [xx, xy, yy] = flat
    ? [new Float32Array(n), new Float32Array(n), new Float32Array(n)]
    : [
        tensor(({ gx }) => Float32Array.from(gx, (v) => v * v)),
        tensor(({ gx, gy }) => Float32Array.from(gx, (v, i) => v * gy[i]!)),
        tensor(({ gy }) => Float32Array.from(gy, (v) => v * v)),
      ];

  // A large region is split only where its flow really turns, into the four directions the floats can take.
  const spans = regionsOf(labels, width, height);
  const sums = spans.area.map(() => [0, 0, 0]);
  for (let p = 0; p < n; p++) {
    const s = sums[spans.id[p]!]!;
    s[0]! += xx[p]!;
    s[1]! += xy[p]!;
    s[2]! += yy[p]!;
  }
  const coherent = sums.map(([a, b, c]) => Math.hypot(a! - c!, 2 * b!) / (a! + c! || 1));
  const combined = Uint8Array.from(labels, (label, p) => {
    const r = spans.id[p]!;
    if (flat || label === ground || spans.area[r]! < base * SPLIT_AREA || coherent[r]! >= TURNS) {
      return label * 5 + 4;
    }
    const deg =
      (((0.5 * Math.atan2(2 * xy[p]!, xx[p]! - yy[p]!) + Math.PI / 2) * 180) / Math.PI + 180) % 180;
    return label * 5 + (Math.round(deg / 45) % 4);
  });
  const split = flat ? combined : mode(mode(combined, width, height), width, height);
  for (let min = Math.ceil(base * MIN_AREA); ; min = Math.ceil(min * 1.5)) {
    absorb(split, width, height, min);
    const { label } = regionsOf(split, width, height);
    if (label.filter((l) => Math.floor(l / 5) !== ground).length <= MAX_REGIONS || min > n / 4) {
      break;
    }
  }
  // Lines are for what lies inside a region: clear of the subject's edge, where the cloth begins, and of the
  // boundaries between regions, which the colours already draw.
  const worked = (p: number) => {
    const [x, y] = [p % width, Math.floor(p / width)];
    const around = (r: number) =>
      Array.from({ length: (2 * r + 1) ** 2 }, (_, k) => {
        const q =
          Math.min(height - 1, Math.max(0, y + Math.floor(k / (2 * r + 1)) - r)) * width +
          Math.min(width - 1, Math.max(0, x + (k % (2 * r + 1)) - r));
        return Math.floor(split[q]! / 5);
      });
    return (
      around(2).every((l) => l !== ground) &&
      around(1).every((l) => l === Math.floor(split[p]! / 5))
    );
  };

  // Each region is traced on its own, its outline rounded, and its floats run along its flow: the mean of the field
  // over it, and where there is none, the flow of the whole picture.
  const { id, label, area } = regionsOf(split, width, height);
  const box = area.map(() => ({
    x0: width,
    y0: height,
    x1: 0,
    y1: 0,
    xx: 0,
    xy: 0,
    yy: 0,
    x: 0,
    y: 0,
    mxx: 0,
    myy: 0,
    mxy: 0,
  }));
  const whole = [0, 0, 0];
  for (let p = 0; p < n; p++) {
    const [x, y, m] = [p % width, Math.floor(p / width), box[id[p]!]!];
    [m.x0, m.y0, m.x1, m.y1] = [
      Math.min(m.x0, x),
      Math.min(m.y0, y),
      Math.max(m.x1, x),
      Math.max(m.y1, y),
    ];
    m.xx += xx[p]!;
    m.xy += xy[p]!;
    m.yy += yy[p]!;
    m.x += x;
    m.y += y;
    m.mxx += x * x;
    m.myy += y * y;
    m.mxy += x * y;
    if (Math.floor(split[p]! / 5) !== ground) {
      whole[0]! += xx[p]!;
      whole[1]! += xy[p]!;
      whole[2]! += yy[p]!;
    }
  }
  const traced: Array<{
    rings: Array<Array<Pt>>;
    angle: number;
    area: number;
    slot: (typeof SLOTS)[number];
  }> = [];
  area.forEach((size, r) => {
    const slot = slotOf.get(Math.floor(label[r]! / 5));
    if (slot === undefined) {
      return;
    }
    const m = box[r]!;
    const [cx, cy] = [m.x / size, m.y / size];
    // A graphic's region has its floats along its own shape; a photograph's along its flow.
    const angle = flat
      ? (0.5 *
          Math.atan2(
            2 * (m.mxy / size - cx * cy),
            m.mxx / size - cx * cx - (m.myy / size - cy * cy),
          ) *
          180) /
        Math.PI
      : m.xx + m.yy > size * FLAT
        ? along(m.xx, m.xy, m.yy)
        : along(whole[0]!, whole[1]!, whole[2]!);
    const [w, h] = [m.x1 - m.x0 + 1, m.y1 - m.y0 + 1];
    const mask = Array.from({ length: w * h }, (_, k) =>
      id[(m.y0 + Math.floor(k / w)) * width + m.x0 + (k % w)] === r ? 1 : 0,
    );
    for (const { coordinates } of contours().size([w, h]).thresholds([0.5])(mask)) {
      for (const polygon of coordinates) {
        const [outer, ...holes] = polygon.map((ring) =>
          rounded(
            simplify(
              ring.slice(0, -1).map(([x, y]) => [x! + m.x0, y! + m.y0] as Pt),
              eps,
            ),
          ),
        );
        if (outer && outer.length >= 3 && areaOf(outer) >= 1.5) {
          const rings = [outer, ...holes.filter((hole) => hole.length >= 3 && areaOf(hole) >= 1.5)];
          traced.push({ rings, angle: flat ? angle : Math.round(angle / 5) * 5, area: size, slot });
        }
      }
    }
  });
  if (traced.length === 0) {
    return { name: "Your image", hero: [], fine: [] };
  }

  // Fit what is worked into the field, whatever bare margin the picture had.
  const xs = traced.flatMap((t) => t.rings[0]!.map((p) => p[0]));
  const ys = traced.flatMap((t) => t.rings[0]!.map((p) => p[1]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((FIELD.x1 - FIELD.x0) / (x1 - x0), (FIELD.y1 - FIELD.y0) / (y1 - y0));
  const [ox, oy] = [
    (FIELD.x0 + FIELD.x1) / 2 - ((x0 + x1) / 2) * scale,
    (FIELD.y0 + FIELD.y1) / 2 - ((y0 + y1) / 2) * scale,
  ];
  const into = ([x, y]: Pt): Pt => [
    Math.round(Math.min(FIELD.x1, Math.max(FIELD.x0, x * scale + ox)) * 10) / 10,
    Math.round(Math.min(FIELD.y1, Math.max(FIELD.y0, y * scale + oy)) * 10) / 10,
  ];
  const patches = traced.map((t) => ({
    big: t.area >= base * HERO_AREA,
    patch: {
      rings: t.rings.map((ring) => ring.map(into)),
      angle: t.angle,
      silk: silk[t.slot],
    } satisfies Patch,
  }));

  // The few strong, long edges are stem-stitched, each in the deep tone of the silk it lies on.
  const stitchedBy = new Map<(typeof SLOTS)[number], string>();
  for (const line of flat ? [] : edgesOf(lightness, width, height, worked, eps)) {
    const mid = line[Math.floor(line.length / 2)]!;
    const slot = slotOf.get(
      Math.floor(split[Math.floor(mid[1]) * width + Math.floor(mid[0])]! / 5),
    );
    if (slot !== undefined) {
      stitchedBy.set(
        slot,
        (stitchedBy.get(slot) ?? "") +
          line.map((p, i) => `${i === 0 ? "M" : "L"}${into(p).join(" ")}`).join(""),
      );
    }
  }
  return {
    name: "Your image",
    hero: patches.flatMap((p) => (p.big ? [p.patch] : [])),
    fine: patches.flatMap((p) => (p.big ? [] : [p.patch])),
    lines: [...stitchedBy].map(([slot, d]) => ({
      d,
      at: [0, 0] as Pt,
      scale: 1,
      silk: silk[slot],
      width: LINE_WIDTH,
    })),
  };
};

/** How near a pixel's colour must be to the border's to count as background, in OKLab. */
const GROUND_NEAR = 0.06;
/** The share of the border its commonest colour must cover for the picture to have a background at all. */
const GROUND_SHARE = 0.6;

/**
 * A picture's subject, as its border shows it: a transparent pixel is background, and when most of the border is one
 * colour, every pixel of that colour reachable from the border is background too. A mask of the rest (1 = subject),
 * or nothing when the border is busy, as in a photograph filled to its edges.
 */
export const subjectOf = ({ width, height, data }: Pixels): Uint8Array | undefined => {
  const n = width * height;
  const clear = (i: number) => data[i * 4 + 3]! < 128;
  const lab = (i: number) => oklab(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
  const border = [
    ...Array.from({ length: width }, (_, x) => [x, (height - 1) * width + x]).flat(),
    ...Array.from({ length: height }, (_, y) => [y * width, y * width + width - 1]).flat(),
  ];
  const opaque = border.filter((i) => !clear(i));
  // The border's commonest colour: the border pixel with the most of the border near it.
  const samples = opaque.filter((_, k) => k % Math.max(1, Math.floor(opaque.length / 160)) === 0);
  const counts = samples.map(
    (i) => samples.filter((j) => distance(lab(i), lab(j)) < GROUND_NEAR).length,
  );
  const best = counts.indexOf(Math.max(0, ...counts));
  const ground =
    best >= 0 && counts[best]! >= GROUND_SHARE * samples.length ? lab(samples[best]!) : undefined;
  const background = (i: number) =>
    clear(i) || (ground !== undefined && distance(lab(i), ground) < GROUND_NEAR);
  // Flood the background in from the border, so the same colour inside the subject stays stitched.
  const mask = new Uint8Array(n).fill(1);
  const queue = border.filter(background);
  for (const i of queue) {
    mask[i] = 0;
  }
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k]!;
    const [x, y] = [i % width, Math.floor(i / width)];
    for (const j of [
      x > 0 && i - 1,
      x < width - 1 && i + 1,
      y > 0 && i - width,
      y < height - 1 && i + width,
    ]) {
      if (j !== false && mask[j] === 1 && background(j)) {
        mask[j] = 0;
        queue.push(j);
      }
    }
  }
  const inside = mask.reduce((sum, v) => sum + v, 0);
  return inside === n || inside < n * 0.01 ? undefined : mask;
};
