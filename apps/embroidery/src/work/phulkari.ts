// oxlint-disable typescript/no-non-null-assertion -- ported geometry: indices are in range by construction
import { group, path, shape } from "svjeez";
import type { Color, SceneElement } from "svjeez";

/**
 * Phulkari is worked from the back of hand-spun khaddar in untwisted silk floss: long darning floats, laid side by
 * side so densely that the cloth disappears. The same golden silk looks light or dark depending on which way its
 * floats run, so a bagh's lozenges shimmer as the cloth moves. This module lays floats into outlines (patches)
 * and draws them a row at a time, back and forth, the way the needle goes.
 */

export type Pt = readonly [number, number];

/** One silk, in four tones: the floss in shadow, as it lies, catching light, and at its brightest glint. */
export interface Silk {
  readonly deep: Color;
  readonly base: Color;
  readonly light: Color;
  readonly glint: Color;
  /** The same silk as each bin of float directions sees it, when a lamp lights them differently. */
  readonly binned?: ReadonlyArray<Silk>;
}

/** The directions of floats are told apart in this many bins over 0-180 degrees. */
export const BINS = 8;

/** A float direction's bin: bin 0 runs across and bin BINS/2 down, so the common 0 and 90 degrees sit on a bin's centre. */
export const binOf = (angle: number) =>
  Math.round((((angle % 180) + 180) % 180) / (180 / BINS)) % BINS;

/** An area filled with floats running at one angle (degrees; 0 runs across, 90 runs down). */
export interface Patch {
  /** Outer outline, and any holes, as closed polygons. Filled even-odd. */
  readonly rings: ReadonlyArray<ReadonlyArray<Pt>>;
  readonly angle: number;
  readonly silk: Silk;
}

export interface Weave {
  /** Distance between rows of floats. */
  readonly pitch: number;
  /** The longest float before the needle picks up a thread of the ground. */
  readonly float: number;
  /** Seed for the small irregularities of a hand-worked piece. */
  readonly seed?: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** A small deterministic random source. */
const random = (seed: number) => {
  let s = (seed * 2_654_435_761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100_000) / 100_000;
  };
};

/** One float: from a to b, and the tone the hand left it in (0 deep to 3 glint) before the light moves it. */
interface Float {
  readonly a: Pt;
  readonly b: Pt;
  readonly tone: number;
}

/** The tone a float is scattered around: the light, which turns with its direction, lifts or sinks it from here. */
const NEUTRAL = 1.35;

/** The floats that fill one patch, row by row, alternating direction like the needle. */
const floats = (patch: Patch, weave: Weave, salt: number): Array<Float> => {
  const rng = random((weave.seed ?? 1) * 7919 + salt);
  const t = rad(patch.angle);
  const [c, s] = [Math.cos(t), Math.sin(t)];
  /** Into the stitch frame (x along the float), and back. */
  const into = ([x, y]: Pt): Pt => [x * c + y * s, -x * s + y * c];
  const out = ([u, v]: Pt): Pt => [u * c - v * s, u * s + v * c];
  const rings = patch.rings.map((r) => r.map(into));
  const vs = rings.flat().map((p) => p[1]);
  const [top, bottom] = [Math.min(...vs), Math.max(...vs)];
  const width = weave.pitch * 0.86;
  const result: Array<Float> = [];
  let row = 0;
  for (let v = top + weave.pitch / 2; v < bottom; v += weave.pitch, row++) {
    const xs: Array<number> = [];
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i]!,
          q = ring[(i + 1) % ring.length]!;
        if (p[1] <= v !== q[1] <= v) {
          xs.push(p[0] + ((v - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
        }
      }
    }
    xs.sort((a, b) => a - b);
    const spans: Array<[number, number]> = [];
    for (let i = 0; i + 1 < xs.length; i += 2) {
      // A float can't sit on its own tip: keep half a stroke clear of the outline at both ends.
      const [a, b] = [xs[i]! + width * 0.55, xs[i + 1]! - width * 0.55];
      if (b - a > width * 0.4) {
        spans.push([a, b]);
      }
    }
    // Pickups fall in a slow twill, offset a third of a float on each row, with a little hand wobble.
    const phase = ((row * 0.37) % 1) * weave.float;
    const rowFloats: Array<Float> = [];
    for (const [a, b] of spans) {
      let x = a;
      let next = a + ((phase + rng() * weave.float * 0.25) % weave.float) + weave.float * 0.35;
      while (x < b) {
        const end = Math.min(b, next);
        if (end - x > width * 0.5) {
          const mid = (x + end) / 2;
          const sheen = Math.sin((mid + v * 0.6) / 37 + salt) * 0.55;
          const tone = Math.max(0, Math.min(3, Math.round(NEUTRAL + sheen + (rng() - 0.5) * 0.9)));
          rowFloats.push({ a: out([x, v]), b: out([end, v]), tone });
        }
        x = end + Math.max(0.9, width * 0.55);
        next = x + weave.float * (0.8 + rng() * 0.4);
      }
    }
    if (row % 2 === 1) {
      rowFloats.reverse().forEach((f, i, all) => (all[i] = { a: f.b, b: f.a, tone: f.tone }));
    }
    result.push(...rowFloats);
  }
  return result;
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Path data for floats. */
const pathData = (fs: ReadonlyArray<Float>) =>
  fs.map((f) => `M${r1(f.a[0])} ${r1(f.a[1])}L${r1(f.b[0])} ${r1(f.b[1])}`).join("");

const TONES = ["deep", "base", "light", "glint"] as const;

/** Group patches by silk (worked one silk at a time, in the order given) and each silk's floats by tone and direction. */
const layers = (patches: ReadonlyArray<Patch>, weave: Weave) => {
  const silks: Array<Silk> = [];
  for (const p of patches) {
    if (!silks.includes(p.silk)) {
      silks.push(p.silk);
    }
  }
  return silks.flatMap((silk) => {
    const fs = patches.flatMap((p) =>
      p.silk === silk
        ? floats(p, weave, patches.indexOf(p)).map((f) => ({
            ...f,
            bin: silk.binned ? binOf(p.angle) : 0,
          }))
        : [],
    );
    return TONES.flatMap((tone, k) =>
      Array.from({ length: silk.binned ? BINS : 1 }, (_, bin) => {
        const own = fs.filter((f) => f.tone === k && f.bin === bin);
        return own.length > 0
          ? [{ paint: (silk.binned?.[bin] ?? silk)[tone], d: pathData(own) }]
          : [];
      }).flat(),
    );
  });
};

/**
 * The needle's route through one patch: its rows, back and forth, as one line, the same rows floats() lays. Drawn as
 * a mask, it uncovers the patch's floats in the order a hand lays them.
 */
export const route = (patch: Patch, pitch: number) => {
  const t = rad(patch.angle);
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const into = ([x, y]: Pt): Pt => [x * c + y * s, -x * s + y * c];
  const out = ([u, v]: Pt): Pt => [u * c - v * s, u * s + v * c];
  const rings = patch.rings.map((r) => r.map(into));
  const vs = rings.flat().map((q) => q[1]);
  const [top, bottom] = [Math.min(...vs), Math.max(...vs)];
  const pts: Array<Pt> = [];
  for (let v = top + pitch / 2, row = 0; v < bottom; v += pitch, row++) {
    const xs: Array<number> = [];
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!,
          b = ring[(i + 1) % ring.length]!;
        if (a[1] <= v !== b[1] <= v) {
          xs.push(a[0] + ((v - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      }
    }
    if (xs.length < 2) {
      continue;
    }
    const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
    pts.push(...(row % 2 ? [out([hi, v]), out([lo, v])] : [out([lo, v]), out([hi, v])]));
  }
  let length = 0;
  for (let i = 1; i < pts.length; i++) {
    length += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  }
  return {
    d: pts.length > 0 ? `M${pts.map((q) => `${r1(q[0])} ${r1(q[1])}`).join("L")}` : "",
    length,
  };
};

interface SatinProps {
  readonly patches: ReadonlyArray<Patch>;
  readonly weave: Weave;
  /** A thread that isn't flat floss: marks laid along every float, its twist or the stitches that hold it down. */
  readonly ply?: Ply;
}

interface Ply {
  readonly color: Color;
  readonly opacity: number;
  /** Mark, then gap, along the float. */
  readonly dash: readonly [number, number];
  /** How much wider than the float the marks run. */
  readonly widen?: number;
}

/** Patches of satin-darned silk: each silk's floats, one path per tone and float direction. */
export const satin = ({ patches, weave, ply }: SatinProps): SceneElement => {
  const width = weave.pitch * 0.86;
  return group(
    layers(patches, weave).map((l) =>
      group([
        shape({
          geometry: path.parse(l.d),
          stroke: { paint: l.paint, width: r1(width), cap: "round" },
        }),
        ply &&
          shape({
            geometry: path.parse(l.d),
            opacity: ply.opacity,
            stroke: {
              paint: ply.color,
              width: +(width + (ply.widen ?? 0)).toFixed(2),
              cap: "flat",
              dash: [...ply.dash],
            },
          }),
      ]),
    ),
  );
};

/* ——— Geometry helpers for building patches ——— */

/** A cubic Bézier sampled into points (excluding its start). */
const bezier = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 10): Array<Pt> =>
  Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n,
      u = 1 - t;
    return [
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ] as Pt;
  });

/** A closed outline from a start point and a list of cubic segments [c1, c2, end]. */
export const curve = (start: Pt, ...segments: ReadonlyArray<readonly [Pt, Pt, Pt]>): Array<Pt> => {
  const pts: Array<Pt> = [start];
  let at = start;
  for (const [c1, c2, end] of segments) {
    pts.push(...bezier(at, c1, c2, end));
    at = end;
  }
  return pts;
};

/**
 * A satin band along a spine: quads between neighbouring spine points, each filled with floats laid across the
 * band, so a curving neck or stem turns its sheen as it bends. `widths` gives the band's width at each point.
 */
export const band = (
  spine: ReadonlyArray<Pt>,
  widths: ReadonlyArray<number>,
  silk: Silk,
): Array<Patch> => {
  const normal = (i: number): Pt => {
    const a = spine[Math.max(0, i - 1)]!,
      b = spine[Math.min(spine.length - 1, i + 1)]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  };
  const edge = (i: number, side: 1 | -1): Pt => {
    const n = normal(i),
      w = (widths[i] ?? widths.at(-1)!) / 2;
    return [spine[i]![0] + n[0] * w * side, spine[i]![1] + n[1] * w * side];
  };
  return spine.slice(1).map((b, k) => {
    const a = spine[k]!;
    const along = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    return {
      rings: [[edge(k, 1), edge(k + 1, 1), edge(k + 1, -1), edge(k, -1)]],
      angle: along + 90 - 18,
      silk,
    };
  });
};

/** Points along a cubic Bézier, its start included. */
export const spine = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number): Array<Pt> => [
  p0,
  ...bezier(p0, p1, p2, p3, n),
];

/** A lozenge (rhombus) centred on c, split along its diagonals into four triangles. */
export const lozengeQuarters = (c: Pt, w: number, h: number): Array<Array<Pt>> => {
  const [x, y] = c;
  const n: Pt = [x, y - h / 2],
    e: Pt = [x + w / 2, y],
    s: Pt = [x, y + h / 2],
    wv: Pt = [x - w / 2, y];
  return [
    [n, e, c],
    [e, s, c],
    [s, wv, c],
    [wv, n, c],
  ];
};

export const lozenge = (c: Pt, w: number, h: number): Array<Pt> => [
  [c[0], c[1] - h / 2],
  [c[0] + w / 2, c[1]],
  [c[0], c[1] + h / 2],
  [c[0] - w / 2, c[1]],
];

const mirrorX = (pts: ReadonlyArray<Pt>, about = 0): Array<Pt> =>
  pts.map(([x, y]) => [2 * about - x, y] as Pt);
const shift = (pts: ReadonlyArray<Pt>, [dx, dy]: Pt): Array<Pt> =>
  pts.map(([x, y]) => [x + dx, y + dy] as Pt);
const scalePts = (pts: ReadonlyArray<Pt>, k: number, about: Pt = [0, 0]): Array<Pt> =>
  pts.map(([x, y]) => [about[0] + (x - about[0]) * k, about[1] + (y - about[1]) * k] as Pt);
export const mirrorPatch = (p: Patch, about = 0): Patch => ({
  ...p,
  rings: p.rings.map((r) => mirrorX(r, about)),
  angle: 180 - p.angle,
});
export const shiftPatch = (p: Patch, by: Pt): Patch => ({
  ...p,
  rings: p.rings.map((r) => shift(r, by)),
});
export const scalePatch = (p: Patch, k: number, about: Pt = [0, 0]): Patch => ({
  ...p,
  rings: p.rings.map((r) => scalePts(r, k, about)),
});

/**
 * A bagh lozenge: four quarters whose floats alternate across and down, so it shimmers like the real thing, with
 * an optional inner lozenge in a second silk, its quarters turned the other way.
 */
export const baghLozenge = (
  c: Pt,
  w: number,
  h: number,
  silk: Silk,
  inner?: { silk: Silk; scale: number },
): Array<Patch> =>
  lozengeQuarters(c, w, h).flatMap((q, i) => {
    const across = i % 2 === 0 ? 0 : 90;
    if (!inner) {
      return [{ rings: [q], angle: across, silk }];
    }
    const core = scalePts(q, inner.scale, c);
    return [
      { rings: [q, core], angle: across, silk },
      { rings: [core], angle: 90 - across, silk: inner.silk },
    ];
  });
