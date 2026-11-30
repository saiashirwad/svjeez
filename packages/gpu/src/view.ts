/** What a camera sees of a flat quad, and how many texels that needs: the pure math behind a vector texture. No GPU. */

/** A 4x4 matrix, column-major as WebGPU and wgpu-matrix lay it out. */
export type Mat4 = ArrayLike<number>;

export type Size = readonly [width: number, height: number];

/** A flat rectangle `size` wide and high in its model's xy plane, centred on the origin and facing +z. Its uv (0, 0) is the top-left corner and (1, 1) the bottom-right. */
export interface Quad {
  readonly model: Mat4;
  readonly size: Size;
}

/** What the camera sees of a quad. Uv runs over the quad; pixels are the viewport's. */
export interface Seen {
  /** The visible polygon's corners, in uv. */
  readonly poly: ReadonlyArray<readonly [u: number, v: number]>;
  /** The polygon's uv bounds. */
  readonly bounds: readonly [u0: number, v0: number, u1: number, v1: number];
  /** The polygon's area on screen in pixels, and in uv. */
  readonly screenArea: number;
  readonly uvArea: number;
  /** Screen pixels per uv unit along u and along v, at the polygon's centroid. */
  readonly centroid: readonly [alongU: number, alongV: number];
  /** The same at the polygon's nearest corner. */
  readonly nearest: readonly [alongU: number, alongV: number];
  /** The nearest corner's depth: clip w, the distance along the view axis under a perspective projection. */
  readonly depth: number;
}

type Vec4 = readonly [x: number, y: number, z: number, w: number];
type Uv = readonly [u: number, v: number];

const transform = (m: Mat4, x: number, y: number, z: number, w: number): Vec4 => [
  (m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0) * w,
  (m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0) * w,
  (m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 0) * z + (m[14] ?? 0) * w,
  (m[3] ?? 0) * x + (m[7] ?? 0) * y + (m[11] ?? 0) * z + (m[15] ?? 0) * w,
];

/** Signed distances to the six frustum planes of WebGPU clip space: -w <= x, y <= w and 0 <= z <= w. */
const PLANES: ReadonlyArray<(c: Vec4) => number> = [
  (c) => c[3] + c[0],
  (c) => c[3] - c[0],
  (c) => c[3] + c[1],
  (c) => c[3] - c[1],
  (c) => c[2],
  (c) => c[3] - c[2],
];

/** The quad in clip space, which is affine in uv: c(u, v) = origin + u * du + v * dv, uv (0, 0) at the top-left corner. */
const clipFrame = (quad: Quad, viewProjection: Mat4) => {
  const [width, height] = quad.size;
  const clipOf = (x: number, y: number, z: number, w: number) => {
    const world = transform(quad.model, x, y, z, w);

    return transform(viewProjection, world[0], world[1], world[2], world[3]);
  };

  return {
    origin: clipOf(-width / 2, height / 2, 0, 1),
    du: clipOf(width, 0, 0, 0),
    dv: clipOf(0, -height, 0, 0),
  };
};

/**
 * Clips the quad against the view frustum. Undefined when none of it is on screen. Clip space is affine in uv, so the
 * polygon is clipped in uv and each corner's clip position, screen position and pixel density follow from it exactly.
 */
export const visibleOf = (quad: Quad, viewProjection: Mat4, viewport: Size): Seen | undefined => {
  const { origin, du, dv } = clipFrame(quad, viewProjection);
  const at = ([u, v]: Uv): Vec4 => [
    origin[0] + u * du[0] + v * dv[0],
    origin[1] + u * du[1] + v * dv[1],
    origin[2] + u * du[2] + v * dv[2],
    origin[3] + u * du[3] + v * dv[3],
  ];
  const screen = (c: Vec4): Uv => [
    ((c[0] / c[3]) * 0.5 + 0.5) * viewport[0],
    (0.5 - (c[1] / c[3]) * 0.5) * viewport[1],
  ];
  // pixels per uv unit: the derivative of the projected point, (x' w - x w') / w^2, scaled to the viewport
  const density = (uv: Uv): readonly [number, number] => {
    const c = at(uv);
    const along = (d: Vec4) =>
      Math.hypot(
        (0.5 * viewport[0] * (d[0] * c[3] - c[0] * d[3])) / (c[3] * c[3]),
        (0.5 * viewport[1] * (d[1] * c[3] - c[1] * d[3])) / (c[3] * c[3]),
      );

    return [along(du), along(dv)];
  };

  let poly: ReadonlyArray<Uv> = [
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 0],
  ];

  for (const distance of PLANES) {
    const next: Array<Uv> = [];

    for (const [i, a] of poly.entries()) {
      const b = poly[(i + 1) % poly.length] ?? a;
      const da = distance(at(a));
      const db = distance(at(b));

      if (da >= 0) {
        next.push(a);
      }

      if (da >= 0 !== db >= 0) {
        const k = da / (da - db);
        next.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
      }
    }

    poly = next;
  }

  if (poly.length < 3) {
    return undefined;
  }

  let screenArea = 0;
  let uvArea = 0;
  let uc = 0;
  let vc = 0;
  let depth = Infinity;
  let nearest: Uv = [0, 0];
  const bounds: [number, number, number, number] = [1, 1, 0, 0];

  for (const [i, a] of poly.entries()) {
    const b = poly[(i + 1) % poly.length] ?? a;
    const ca = at(a);
    const [ax, ay] = screen(ca);
    const [bx, by] = screen(at(b));
    screenArea += ax * by - bx * ay;
    uvArea += a[0] * b[1] - b[0] * a[1];
    uc += a[0] / poly.length;
    vc += a[1] / poly.length;
    bounds[0] = Math.min(bounds[0], a[0]);
    bounds[1] = Math.min(bounds[1], a[1]);
    bounds[2] = Math.max(bounds[2], a[0]);
    bounds[3] = Math.max(bounds[3], a[1]);

    if (ca[3] < depth) {
      depth = ca[3];
      nearest = a;
    }
  }

  return {
    poly,
    bounds,
    screenArea: Math.abs(screenArea) / 2,
    uvArea: Math.max(Math.abs(uvArea) / 2, 1e-9),
    centroid: density([uc, vc]),
    nearest: density(nearest),
    depth,
  };
};

/** A point on a quad under the pointer. */
export interface Picked {
  /** Where on the quad, 0 to 1 over it from its top-left corner: times a scene's size, the point in the scene. */
  readonly uv: readonly [u: number, v: number];
  /** Its depth, clip w as in `Seen`: of several quads under the pointer, the nearest is the one seen. */
  readonly depth: number;
}

/**
 * The point on the quad under `pointer` (viewport pixels from the top-left, as `viewport` counts them), or undefined
 * when the pointer is off the quad or the point is behind the camera or past the far plane. The pointer's ray meets
 * the quad where clip x / w and y / w equal the pointer's: two equations linear in uv.
 */
export const uvAt = (
  quad: Quad,
  viewProjection: Mat4,
  viewport: Size,
  pointer: readonly [x: number, y: number],
): Picked | undefined => {
  const { origin, du, dv } = clipFrame(quad, viewProjection);
  const x = (pointer[0] / viewport[0]) * 2 - 1;
  const y = 1 - (pointer[1] / viewport[1]) * 2;
  // (origin.x - x origin.w) + u (du.x - x du.w) + v (dv.x - x dv.w) = 0, and the same in y
  const [a1, b1, c1] = [du[0] - x * du[3], dv[0] - x * dv[3], origin[0] - x * origin[3]];
  const [a2, b2, c2] = [du[1] - y * du[3], dv[1] - y * dv[3], origin[1] - y * origin[3]];
  const det = a1 * b2 - a2 * b1;

  if (Math.abs(det) < 1e-12) {
    return undefined;
  }

  const u = (b1 * c2 - b2 * c1) / det;
  const v = (a2 * c1 - a1 * c2) / det;
  const z = origin[2] + u * du[2] + v * dv[2];
  const w = origin[3] + u * du[3] + v * dv[3];

  return u >= 0 && u <= 1 && v >= 0 && v <= 1 && w > 0 && z >= 0 && z <= w
    ? { uv: [u, v], depth: w }
    : undefined;
};

export interface PanelWindow {
  /** The part of the panel to draw, in uv: origin and extent. */
  readonly window: readonly [u: number, v: number, du: number, dv: number];
  /** Its size in texels. */
  readonly size: Size;
}

/**
 * The part of a panel to draw and its size in texels: what is on screen padded a little for filtering at its edges, at the
 * screen density at its centroid, but no more in total than 1.25x the pixels it covers on screen nor 2x the viewport,
 * times `quality`.
 */
export const panelWindow = (
  seen: Seen,
  viewport: Size,
  quality: number,
  maxTexture: number,
): PanelWindow => {
  const pad = 0.01;
  const u = Math.max(0, seen.bounds[0] - pad);
  const v = Math.max(0, seen.bounds[1] - pad);
  const du = Math.min(1, seen.bounds[2] + pad) - u;
  const dv = Math.min(1, seen.bounds[3] + pad) - v;
  const w = du * seen.centroid[0];
  const h = dv * seen.centroid[1];
  const covered = seen.screenArea * Math.min(2, (du * dv) / seen.uvArea);
  const cap = Math.min(1.25 * covered, 2 * viewport[0] * viewport[1]);
  const shrink = Math.min(1, Math.sqrt(cap / (w * h))) * quality;

  return {
    window: [u, v, du, dv],
    size: [
      Math.max(16, Math.min(maxTexture, Math.ceil(w * shrink))),
      Math.max(16, Math.min(maxTexture, Math.ceil(h * shrink))),
    ],
  };
};

/** The allocation a window of `size` texels draws into: the next multiple of 256 on each side, so a moving camera rarely reallocates. */
export const bucket = (size: Size, maxTexture: number): Size => [
  Math.min(maxTexture, Math.ceil(size[0] / 256) * 256),
  Math.min(maxTexture, Math.ceil(size[1] / 256) * 256),
];

const power = (n: number, low: number, high: number) =>
  2 ** Math.round(Math.log2(Math.min(high, Math.max(low, n))));

/**
 * A tile's size in texels: enough for one repeat (`tile` world units, on a quad `quadSize` world units) at the density of
 * the nearest visible point, times `quality`, rounded to a power of two (128 to 4096 wide) so it is redrawn only when that
 * size class changes. `aspect` is the scene's width over its height.
 */
export const tileSize = (
  seen: Seen,
  quadSize: Size,
  tile: Size,
  aspect: number,
  quality: number,
  maxTexture: number,
): Size => {
  const across = Math.max(
    (seen.nearest[0] / quadSize[0]) * tile[0],
    (seen.nearest[1] / quadSize[1]) * tile[1] * aspect,
  );
  const width = power(across * quality, 128, Math.min(maxTexture, 4096));

  return [width, power(width / aspect, 16, Math.min(maxTexture, 4096))];
};

/** A texture as `budget()` sees it. */
export interface Budgeted {
  quality: number;
  /** Smoothed draw and upload ms per frame. */
  readonly cost: number;
  readonly stats: { readonly visible: boolean; readonly distance: number };
}

export interface BudgetOptions {
  /** Draw and upload ms per frame the textures share. */
  readonly ms: number;
}

/**
 * Shares a per-frame drawing budget across textures; call it once a frame after their updates. Over budget, the farthest
 * visible texture gets 10% coarser (down to quality 0.3); under 60% of it, the nearest visible one below quality 1 gets 5%
 * sharper. Returns the smoothed ms the textures cost together.
 */
export const budget = (textures: ReadonlyArray<Budgeted>, options: BudgetOptions): number => {
  const total = textures.reduce((sum, texture) => sum + texture.cost, 0);
  const byDistance = textures
    .filter((texture) => texture.stats.visible)
    .sort((a, b) => a.stats.distance - b.stats.distance);

  if (total > options.ms) {
    const farthest = byDistance.findLast((texture) => texture.quality > 0.3);

    if (farthest) {
      farthest.quality = Math.max(0.3, farthest.quality * 0.9);
    }
  } else if (total < options.ms * 0.6) {
    const nearest = byDistance.find((texture) => texture.quality < 1);

    if (nearest) {
      nearest.quality = Math.min(1, nearest.quality * 1.05);
    }
  }

  return total;
};
