import { layerMatrix, times } from "./check/boxes";
import type { Matrix } from "./check/boxes";
import type { FontKind } from "./font/font";
import { contoursOf, lengthOf, mixGeometry } from "./model/geometry";
import { isArray } from "./model/guards";
import type {
  Animated,
  Blend,
  Color,
  Contour,
  Face,
  Paint,
  Rgba,
  Scene,
  SceneNode,
  Scheme,
  Stroke,
  Vec,
} from "./model/ir";
import { isLane } from "./model/lane";
import { segmentAt, valueAt } from "./model/sample";
import { mixNumber, mixVec } from "./model/steps";
import type { Seconds } from "./model/time";

/** A scene drawn at one time: flat ops in paint order that a rasterizer replays without reading the scene. Lengths are scene units; it is plain JSON. */
export interface DrawList {
  readonly size: Vec;
  readonly t: Seconds;
  readonly scheme: Scheme;
  /** The scene's font families, for a consumer to load before it draws text. */
  readonly fonts: ReadonlyArray<DrawFont>;
  readonly ops: ReadonlyArray<DrawOp>;
}

export interface DrawFont {
  /** The name a run's `face.family` gives. */
  readonly family: string;
  /** CSS families to fall back to, in order. */
  readonly fallback: ReadonlyArray<string>;
  readonly faces: ReadonlyArray<DrawFace>;
}

export interface DrawFace {
  readonly weight: number;
  readonly italic: boolean;
  /** `system` for an installed font, which brings no file. */
  readonly format: FontKind;
  /** The font file, as a `data:` URL. */
  readonly href?: string;
}

/** Where an op draws: the node it comes from, and the matrix from that node's own units to scene units. */
export interface DrawPlace {
  readonly key: string;
  readonly id?: string;
  readonly matrix: Matrix;
}

export type DrawOp = DrawPath | DrawText | DrawImage | DrawPush | DrawPop | DrawUnsupported;

/** Cubic contours and the rule that fills them. */
export interface DrawOutline {
  readonly contours: ReadonlyArray<Contour>;
  readonly rule: "nonzero" | "evenodd";
}

/** A filled and/or stroked outline. The fill is painted first unless `stroke.under`. */
export interface DrawPath extends DrawPlace, DrawOutline {
  readonly kind: "path";
  readonly fill?: DrawPaint;
  readonly stroke?: DrawStroke;
}

/** Straight-alpha color from 0 to 1, with any fill or run opacity already multiplied in. */
export type DrawPaint =
  | { readonly kind: "color"; readonly rgba: Rgba }
  /** `matrix` maps the gradient's own units into the op's; padded past its ends. */
  | {
      readonly kind: "linear";
      readonly from: Vec;
      readonly to: Vec;
      readonly stops: ReadonlyArray<DrawStop>;
      readonly matrix: Matrix;
    }
  | {
      readonly kind: "radial";
      readonly center: Vec;
      readonly radius: number;
      readonly stops: ReadonlyArray<DrawStop>;
      readonly matrix: Matrix;
    };

export interface DrawStop {
  readonly offset: number;
  readonly rgba: Rgba;
}

/** A stroke in Canvas2D and SVG terms. A trim is already folded into `dash`. */
export interface DrawStroke {
  readonly paint: DrawPaint;
  readonly width: number;
  readonly cap: "butt" | "round" | "square";
  readonly join: "miter" | "round" | "bevel";
  readonly miterLimit: number;
  /** Dash and gap lengths, and how far into the pattern the outline starts (Canvas2D's `lineDashOffset`). */
  readonly dash?: { readonly array: ReadonlyArray<number>; readonly offset: number };
  /** Painted beneath the fill. */
  readonly under: boolean;
  /** `width` is in scene units, not scaled by the op's matrix. */
  readonly fixedWidth: boolean;
}

/** Lines of text, each run set from its baseline-left point `at` in the font at `size`. */
export interface DrawText extends DrawPlace {
  readonly kind: "text";
  readonly size: number;
  readonly runs: ReadonlyArray<DrawRun>;
  readonly stroke?: DrawStroke;
}

export interface DrawRun {
  readonly text: string;
  readonly at: Vec;
  /** Each glyph's advance, letter spacing included. */
  readonly advances: ReadonlyArray<number>;
  readonly letterSpacing: number;
  readonly face: Face;
  readonly fill?: DrawPaint;
  /** The glyphs as contours in the op's units, when the font could be read. */
  readonly outline?: ReadonlyArray<Contour>;
}

/** An image drawn into the box from 0 to `size`, showing `view` (x, y, width, height in `natural` units) or all of it. */
export interface DrawImage extends DrawPlace {
  readonly kind: "image";
  readonly href: string;
  readonly natural: Vec;
  readonly view?: readonly [number, number, number, number];
  readonly size: Vec;
}

/** Opens a layer: the ops up to its `pop` are drawn alone, then filtered by `effects`, masked by the alpha of `mask`, clipped to `clip` (in the op's units) and composited with `opacity` and `blend`. */
export interface DrawPush extends DrawPlace {
  readonly kind: "push";
  readonly opacity: number;
  readonly blend?: Blend;
  readonly clip?: DrawOutline;
  readonly mask?: ReadonlyArray<DrawOp>;
  readonly effects: ReadonlyArray<DrawEffect>;
}

export interface DrawPop extends DrawPlace {
  readonly kind: "pop";
}

/** A layer filter, in the push's units. Blur radii are standard deviations; `adjust` reads as the CSS filters of the same names, in this order. */
export type DrawEffect =
  | { readonly kind: "blur"; readonly radius: number }
  | {
      readonly kind: "adjust";
      readonly saturate: number;
      /** Degrees. */
      readonly hue: number;
      readonly brightness: number;
      readonly contrast: number;
    }
  | { readonly kind: "shadow"; readonly offset: Vec; readonly blur: number; readonly rgba: Rgba };

/** What a draw list can't carry. The node's other ops still draw, as the SVG's fallback would. */
export type UnsupportedFeature =
  | "fill:pattern"
  | "stroke:pattern"
  | "effect:displace"
  | "effect:noise"
  | "effect:emboss"
  | "shader"
  | "slot"
  | "text:along";

export interface DrawUnsupported extends DrawPlace {
  readonly kind: "unsupported";
  readonly feature: UnsupportedFeature;
}

export interface DrawListOptions {
  /** The color scheme tokens are read in, and nodes shown in only one scheme are kept for. Default light. */
  readonly scheme?: Scheme;
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** `share` of the way from `a` to `b`, premultiplied as CSS mixes colors. */
const mixRgba = (a: Rgba, b: Rgba, share: number): Rgba => {
  const alpha = a[3] + (b[3] - a[3]) * share;
  const channel = (i: 0 | 1 | 2) =>
    alpha === 0 ? 0 : (a[i] * a[3] + (b[i] * b[3] - a[i] * a[3]) * share) / alpha;

  return [channel(0), channel(1), channel(2), alpha];
};

/** The dash that shows only `[from, to]` of an outline `length` long under the dash `pattern` (solid when empty), `offset` into it. */
const trimmedDash = (
  pattern: ReadonlyArray<number>,
  offset: number,
  length: number,
  [from, to]: Vec,
): DrawStroke["dash"] => {
  const pieces = pattern.length % 2 === 1 ? [...pattern, ...pattern] : pattern;
  const period = pieces.reduce((sum, n) => sum + n, 0);
  const [start, end] = [from * length, to * length];
  const kept: Array<readonly [number, number]> = period > 0 || end <= start ? [] : [[start, end]];

  for (let at = -(((offset % period) + period) % period), i = 0; period > 0 && at <= end; i++) {
    const piece = pieces[i % pieces.length] ?? 0;
    const [a, b] = [Math.max(at, start), Math.min(at + piece, end)];

    if (i % 2 === 0 && (piece === 0 ? at >= start : b > a)) {
      kept.push([a, b]);
    }
    at += piece;
  }
  const [first] = kept;

  return (
    first && {
      array: [
        ...kept.flatMap(([a, b], k) => (k === 0 ? [b - a] : [a - (kept[k - 1]?.[1] ?? 0), b - a])),
        length + 1,
      ],
      offset: first[0] > 0 ? -first[0] : 0,
    }
  );
};

/** The scene at `t` as a draw list, in `scheme` (light by default). Pure: it reads no DOM and gives the same list for the same scene and time. */
export const drawList = (scene: Scene, t: Seconds, options: DrawListOptions = {}): DrawList => {
  const scheme = options.scheme ?? "light";

  const rgba = (color: Color): Rgba =>
    isArray(color) ? color : (scene.tokens[color.name]?.[scheme] ?? [0, 0, 0, 0]);

  /** A paint with its tokens read in the scheme; undefined for a pattern. */
  const resolved = (paint: Paint): DrawPaint | undefined => {
    if (isArray(paint) || paint.kind === "token") {
      return { kind: "color", rgba: rgba(paint) };
    }

    if (paint.kind === "pattern") {
      return undefined;
    }
    const stops = paint.stops.map((stop) => ({ offset: stop.offset, rgba: rgba(stop.color) }));

    if (paint.kind === "linear") {
      return { kind: "linear", from: paint.from, to: paint.to, stops, matrix: IDENTITY };
    }
    const squash = paint.squash ?? 1;

    return {
      kind: "radial",
      center: paint.center,
      radius: paint.radius,
      stops,
      matrix: [1, 0, 0, squash, 0, paint.center[1] * (1 - squash)],
    };
  };

  /** A paint at `t` with tokens read in the scheme and `alpha` multiplied in; undefined for a pattern. */
  const paintAt = (value: Animated<Paint>, alpha: number): DrawPaint | undefined => {
    const { from, to, amount } = isLane(value)
      ? segmentAt(value, t)
      : { from: { value }, to: { value }, amount: 0 };

    const a = resolved(from.value);
    const b = amount === 0 || from === to ? a : resolved(to.value);
    const lerp = (x: number, y: number) => x + (y - x) * amount;

    const mixed: DrawPaint | undefined =
      a === b || !a || !b
        ? a && b
        : a.kind === "color" && b.kind === "color"
          ? { kind: "color", rgba: mixRgba(a.rgba, b.rgba, amount) }
          : a.kind !== "color" && a.kind === b.kind
            ? {
                ...a,
                ...(a.kind === "linear" && b.kind === "linear"
                  ? {
                      from: [lerp(a.from[0], b.from[0]), lerp(a.from[1], b.from[1])],
                      to: [lerp(a.to[0], b.to[0]), lerp(a.to[1], b.to[1])],
                    }
                  : a.kind === "radial" && b.kind === "radial"
                    ? {
                        center: [lerp(a.center[0], b.center[0]), lerp(a.center[1], b.center[1])],
                        radius: lerp(a.radius, b.radius),
                        matrix: [
                          1,
                          0,
                          0,
                          lerp(a.matrix[3], b.matrix[3]),
                          0,
                          lerp(a.center[1], b.center[1]) * (1 - lerp(a.matrix[3], b.matrix[3])),
                        ],
                      }
                    : {}),
                stops: a.stops.map((stop, i) => {
                  const other = b.stops[i] ?? stop;

                  return {
                    offset: lerp(stop.offset, other.offset),
                    rgba: mixRgba(stop.rgba, other.rgba, amount),
                  };
                }),
              }
            : amount < 0.5
              ? a
              : b;

    if (!mixed || alpha === 1) {
      return mixed;
    }
    const faded = ([r, g, bl, al]: Rgba): Rgba => [r, g, bl, al * alpha];

    return mixed.kind === "color"
      ? { kind: "color", rgba: faded(mixed.rgba) }
      : { ...mixed, stops: mixed.stops.map((stop) => ({ ...stop, rgba: faded(stop.rgba) })) };
  };

  const visit = (node: SceneNode, parent: Matrix, out: Array<DrawOp>): void => {
    if (node.scheme !== undefined && node.scheme !== scheme) {
      return;
    }
    const opacity = node.layers.reduce(
      (product, layer) => product * valueAt(layer.opacity, t, mixNumber),
      1,
    );

    if (opacity <= 0) {
      return;
    }
    const matrix = node.layers.reduce<Matrix>(
      (outer, layer) => times(outer, layerMatrix(layer, node.origin, t)),
      times(parent, [1, 0, 0, 1, ...valueAt(node.at, t, mixVec)]),
    );
    const place: DrawPlace = {
      key: node.key,
      ...(node.id !== undefined && { id: node.id }),
      matrix,
    };
    const clip = node.clip && valueAt(node.clip, t, mixGeometry, `clip on "${node.key}"`);

    const effects = node.effects.flatMap((effect): Array<DrawEffect> => {
      if (effect.kind === "blur") {
        return [{ kind: "blur", radius: valueAt(effect.radius, t, mixNumber) }];
      }

      if (effect.kind === "adjust") {
        return [
          {
            kind: "adjust",
            saturate: valueAt(effect.saturate, t, mixNumber),
            hue: valueAt(effect.hue, t, mixNumber),
            brightness: valueAt(effect.brightness, t, mixNumber),
            contrast: valueAt(effect.contrast, t, mixNumber),
          },
        ];
      }

      if (effect.kind === "shadow") {
        const color = paintAt(effect.color, valueAt(effect.opacity, t, mixNumber));

        return [
          {
            kind: "shadow",
            offset: valueAt(effect.offset, t, mixVec),
            blur: valueAt(effect.blur, t, mixNumber),
            rgba: color?.kind === "color" ? color.rgba : [0, 0, 0, 0],
          },
        ];
      }

      return [];
    });

    const layered =
      opacity < 1 ||
      clip !== undefined ||
      node.mask !== undefined ||
      effects.length > 0 ||
      node.blend !== undefined;
    const body: Array<DrawOp> = layered ? [] : out;

    for (const effect of node.effects) {
      if (effect.kind === "displace" || effect.kind === "noise" || effect.kind === "emboss") {
        body.push({ kind: "unsupported", feature: `effect:${effect.kind}`, ...place });
      }
    }

    if (node.shader) {
      body.push({ kind: "unsupported", feature: "shader", ...place });
    } else if (node.slot !== undefined) {
      body.push({ kind: "unsupported", feature: "slot", ...place });
    }

    const stroked = (stroke: Stroke, trim: Vec | undefined, contours: ReadonlyArray<Contour>) => {
      const paint = paintAt(stroke.color, 1);
      const width = valueAt(stroke.width, t, mixNumber);
      const offset = stroke.dashOffset === undefined ? 0 : valueAt(stroke.dashOffset, t, mixNumber);

      if (!paint) {
        body.push({ kind: "unsupported", feature: "stroke:pattern", ...place });
      }
      const dash =
        trim === undefined
          ? stroke.dash && { array: stroke.dash, offset }
          : trimmedDash(
              stroke.dash ?? [],
              offset,
              lengthOf({ kind: "path", contours, rule: "nonzero" }),
              trim,
            );

      return paint && width > 0 && (trim === undefined || dash)
        ? {
            paint,
            width,
            cap: stroke.cap === "flat" ? ("butt" as const) : stroke.cap,
            join:
              stroke.join === "sharp"
                ? ("miter" as const)
                : stroke.join === "flat"
                  ? ("bevel" as const)
                  : ("round" as const),
            miterLimit: 4,
            ...(dash && { dash }),
            under: stroke.under,
            fixedWidth: stroke.fixedWidth,
          }
        : undefined;
    };

    const filled = (value: Animated<Paint> | undefined, alpha: Animated<number> | undefined) => {
      const paint = value && paintAt(value, alpha === undefined ? 1 : valueAt(alpha, t, mixNumber));

      if (value && !paint) {
        body.push({ kind: "unsupported", feature: "fill:pattern", ...place });
      }

      return paint;
    };

    const pathOp = (
      contours: ReadonlyArray<Contour>,
      rule: DrawOutline["rule"],
      fill: DrawPaint | undefined,
      stroke: DrawStroke | undefined,
    ): void => {
      if (fill || stroke) {
        body.push({
          kind: "path",
          ...place,
          contours,
          rule,
          ...(fill && { fill }),
          ...(stroke && { stroke }),
        });
      }
    };

    if (node.kind === "group") {
      for (const child of node.children) {
        visit(child, matrix, body);
      }
    } else if (node.kind === "shape") {
      const geometry = valueAt(node.geometry, t, mixGeometry, `"${node.key}"`);
      const contours = contoursOf(geometry);
      const trim = node.trim && valueAt(node.trim, t, mixVec);

      pathOp(
        contours,
        geometry.kind === "path" ? geometry.rule : "nonzero",
        filled(node.fill, node.fillOpacity),
        node.stroke && stroked(node.stroke, trim, contours),
      );
    } else if (node.kind === "text" && node.along) {
      body.push({ kind: "unsupported", feature: "text:along", ...place });
    } else if (node.kind === "text" && node.trim !== undefined) {
      // As the SVG draws it: the runs' outlines as one shape, filled as most of its runs are.
      const runs = node.lines.flatMap((line) => line.runs);
      const looks = runs.map((run) => JSON.stringify(run.fill));
      const share = (look: string | undefined) => looks.filter((each) => each === look).length;
      const fill =
        runs[looks.reduce((best, look, i) => (share(look) > share(looks[best]) ? i : best), 0)]
          ?.fill;
      const contours = runs.flatMap((run) => run.outline ?? []);
      const clear =
        fill !== undefined && !isLane(fill) && isArray(fill) && fill.every((n) => n === 0);

      pathOp(
        contours,
        "nonzero",
        clear ? undefined : filled(fill, node.fillOpacity),
        node.stroke && stroked(node.stroke, valueAt(node.trim, t, mixVec), contours),
      );
    } else if (node.kind === "text") {
      const runs = node.lines.flatMap((line) =>
        line.runs.map((run): DrawRun => {
          const fill = filled(run.fill, run.opacity ?? node.fillOpacity);

          return {
            text: run.text,
            at: run.at,
            advances: run.advances,
            letterSpacing: run.letterSpacing ?? 0,
            face: run.face,
            ...(fill && { fill }),
            ...(run.outline && { outline: run.outline }),
          };
        }),
      );
      const stroke = node.stroke && stroked(node.stroke, undefined, []);

      body.push({ kind: "text", ...place, size: node.size, runs, ...(stroke && { stroke }) });
    } else {
      body.push({
        kind: "image",
        ...place,
        href: node.href,
        natural: node.natural,
        ...(node.view && { view: node.view }),
        size: node.size,
      });
    }

    if (!layered) {
      return;
    }
    const mask: Array<DrawOp> = [];

    if (node.mask) {
      visit(node.mask, matrix, mask);
    }

    out.push(
      {
        kind: "push",
        ...place,
        opacity,
        ...(node.blend && { blend: node.blend }),
        ...(clip && {
          clip: { contours: contoursOf(clip), rule: clip.kind === "path" ? clip.rule : "nonzero" },
        }),
        ...(node.mask && { mask }),
        effects,
      },
      ...body,
      { kind: "pop", ...place },
    );
  };
  const ops: Array<DrawOp> = [];

  visit(scene.root, IDENTITY, ops);

  return {
    size: scene.size,
    t,
    scheme,
    fonts: Object.entries(scene.fonts).map(([family, { fallback, faces }]) => ({
      family,
      fallback,
      faces: faces.map((font) => ({
        weight: font.weight,
        italic: font.italic,
        format: font.format,
        ...(font.href && { href: font.href }),
      })),
    })),
    ops,
  };
};
