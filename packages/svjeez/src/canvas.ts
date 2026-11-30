/** Draws a draw list (`svjeez/render`'s `drawList()`) with Canvas2D. Browser only: it needs Path2D, OffscreenCanvas and, to preload, the DOM. */
import type {
  DrawFont,
  DrawList,
  DrawOp,
  DrawOutline,
  DrawPaint,
  DrawPush,
  DrawStroke,
} from "./render";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const images = new Map<string, HTMLImageElement>();
const loadedFonts = new Set<string>();

/** Loads the list's images and registers its embedded fonts with `document.fonts`, so `drawCanvas` can draw them at once. Each is loaded once per page. */
export const preload = async (list: DrawList): Promise<void> => {
  const hrefs = (ops: ReadonlyArray<DrawOp>): Array<string> =>
    ops.flatMap((op) =>
      op.kind === "image" ? [op.href] : op.kind === "push" && op.mask ? hrefs(op.mask) : [],
    );

  await Promise.all([
    ...[...new Set(hrefs(list.ops))].map(async (href) => {
      if (images.has(href)) {
        return;
      }
      const image = new Image();

      image.src = href;
      await image.decode();
      images.set(href, image);
    }),
    ...list.fonts.flatMap(({ family, faces }) =>
      faces.map(async ({ weight, italic, href }) => {
        const key = [family, weight, italic, href].join("|");

        if (href === undefined || loadedFonts.has(key)) {
          return;
        }
        loadedFonts.add(key);
        document.fonts.add(
          await new FontFace(`svj:${family}`, `url(${href})`, {
            weight: String(weight),
            style: italic ? "italic" : "normal",
          }).load(),
        );
      }),
    ),
  ]);
};

const paths = new WeakMap<object, Path2D>();

const pathOf = (contours: DrawOutline["contours"]): Path2D => {
  const known = paths.get(contours);

  if (known) {
    return known;
  }
  const path = new Path2D();

  for (const { start, curves, closed } of contours) {
    path.moveTo(start[0], start[1]);

    for (const [c1, c2, to] of curves) {
      path.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], to[0], to[1]);
    }

    if (closed) {
      path.closePath();
    }
  }
  paths.set(contours, path);

  return path;
};

const css = ([r, g, b, a]: readonly [number, number, number, number]): string =>
  `rgba(${[r, g, b].map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255)).join(",")},${a})`;

/** A Canvas2D style for a paint, in the units ctx is drawing in. A gradient's own matrix is left to the caller. */
const styleOf = (ctx: Ctx, paint: DrawPaint): string | CanvasGradient => {
  if (paint.kind === "color") {
    return css(paint.rgba);
  }
  const gradient =
    paint.kind === "linear"
      ? ctx.createLinearGradient(paint.from[0], paint.from[1], paint.to[0], paint.to[1])
      : ctx.createRadialGradient(
          paint.center[0],
          paint.center[1],
          0,
          paint.center[0],
          paint.center[1],
          Math.max(paint.radius, 1e-6),
        );

  for (const stop of paint.stops) {
    gradient.addColorStop(Math.min(1, Math.max(0, stop.offset)), css(stop.rgba));
  }

  return gradient;
};

const strokeWith = (ctx: Ctx, stroke: DrawStroke, draw: () => void): void => {
  ctx.strokeStyle = styleOf(ctx, stroke.paint);
  ctx.lineWidth = stroke.width;
  ctx.lineCap = stroke.cap;
  ctx.lineJoin = stroke.join;
  ctx.miterLimit = stroke.miterLimit;
  ctx.setLineDash(stroke.dash ? [...stroke.dash.array] : []);
  ctx.lineDashOffset = stroke.dash?.offset ?? 0;
  draw();
};

const familyOf = (fonts: ReadonlyArray<DrawFont>, family: string): string => {
  const found = fonts.find((each) => each.family === family);

  if (found?.faces.some((face) => face.href !== undefined)) {
    return [JSON.stringify(`svj:${family}`), ...found.fallback].join(", ");
  }

  return /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|math|emoji|ui-[a-z-]+)$/i.test(
    family,
  )
    ? family
    : [JSON.stringify(family), ...(found?.fallback ?? [])].join(", ");
};

const drawOne = (ctx: Ctx, op: DrawOp, fonts: ReadonlyArray<DrawFont>): void => {
  if (op.kind === "path") {
    const path = pathOf(op.contours);

    const fill = () => {
      if (!op.fill) {
        return;
      }
      ctx.save();
      ctx.transform(...op.matrix);
      ctx.fillStyle = styleOf(ctx, op.fill);

      if (op.fill.kind === "color" || new DOMMatrix([...op.fill.matrix]).isIdentity) {
        ctx.fill(path, op.rule);
      } else {
        // Draw in the gradient's own units, the outline mapped back into them.
        const flat = new Path2D();

        flat.addPath(path, new DOMMatrix([...op.fill.matrix]).inverse());
        ctx.transform(...op.fill.matrix);
        // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- Canvas2D's fill, not Array's.
        ctx.fill(flat, op.rule);
      }
      ctx.restore();
    };

    const stroke = () => {
      if (!op.stroke) {
        return;
      }
      ctx.save();

      // A fixed width is in the outer units: stroke the outline mapped out of the op's own.
      if (op.stroke.fixedWidth) {
        const outer = new Path2D();

        outer.addPath(path, new DOMMatrix([...op.matrix]));
        strokeWith(ctx, op.stroke, () => ctx.stroke(outer));
      } else {
        ctx.transform(...op.matrix);
        strokeWith(ctx, op.stroke, () => ctx.stroke(path));
      }
      ctx.restore();
    };

    if (op.stroke?.under) {
      stroke();
      fill();
    } else {
      fill();
      stroke();
    }

    return;
  }

  if (op.kind === "text") {
    ctx.save();
    ctx.transform(...op.matrix);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";

    for (const run of op.runs) {
      ctx.font = `${run.face.italic ? "italic " : ""}${run.face.weight} ${op.size}px ${familyOf(fonts, run.face.family)}`;
      ctx.letterSpacing = `${run.letterSpacing}px`;

      const fill = () => {
        if (run.fill) {
          ctx.fillStyle = styleOf(ctx, run.fill);
          ctx.fillText(run.text, run.at[0], run.at[1]);
        }
      };

      const { stroke } = op;
      const outline = () => {
        if (stroke) {
          strokeWith(ctx, stroke, () => ctx.strokeText(run.text, run.at[0], run.at[1]));
        }
      };

      if (stroke?.under) {
        outline();
        fill();
      } else {
        fill();
        outline();
      }
    }
    ctx.restore();

    return;
  }

  if (op.kind === "image") {
    const image = images.get(op.href);

    if (!image) {
      return;
    }
    const [w, h] = op.size;

    ctx.save();
    ctx.transform(...op.matrix);
    ctx.imageSmoothingQuality = "high";

    if (op.view) {
      const [vx, vy, vw, vh] = op.view;
      const [sx, sy] = [image.naturalWidth / op.natural[0], image.naturalHeight / op.natural[1]];

      ctx.drawImage(image, vx * sx, vy * sy, vw * sx, vh * sy, 0, 0, w, h);
    } else {
      ctx.drawImage(image, 0, 0, w, h);
    }
    ctx.restore();
  }
};

const spare: Array<OffscreenCanvas> = [];

/** A cleared canvas the size of ctx's, drawing with ctx's transform. */
const layerLike = (ctx: Ctx): OffscreenCanvasRenderingContext2D => {
  const canvas = spare.pop() ?? new OffscreenCanvas(ctx.canvas.width, ctx.canvas.height);

  canvas.width = ctx.canvas.width;
  canvas.height = ctx.canvas.height;
  const layer = canvas.getContext("2d");

  if (!layer) {
    throw new Error("drawCanvas() could not open a 2D context on an OffscreenCanvas.");
  }
  layer.setTransform(ctx.getTransform());

  return layer;
};

/** Draws `layer` onto ctx pixel for pixel: ctx's transform is undone by composing its inverse. */
const composite = (ctx: Ctx, layer: OffscreenCanvasRenderingContext2D): void => {
  const { a, b, c, d, e, f } = ctx.getTransform().inverse();

  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(layer.canvas, 0, 0);
  spare.push(layer.canvas);
};

/** A push needs no layer of its own when ctx's alpha, blend and clip give the same picture: one op that paints once. */
const direct = (ops: ReadonlyArray<DrawOp>, at: number, push: DrawPush): boolean => {
  if (push.effects.length > 0 || push.mask) {
    return false;
  }

  if (push.opacity === 1 && push.blend === undefined) {
    return true;
  }
  const inside: Array<DrawOp> = [];

  for (let i = at + 1, depth = 0; i < ops.length; i++) {
    const op = ops[i];

    if (!op || (op.kind === "pop" && depth === 0)) {
      break;
    }
    depth += op.kind === "push" ? 1 : op.kind === "pop" ? -1 : 0;

    if (op.kind !== "unsupported") {
      inside.push(op);
    }
  }
  const [only] = inside;

  return (
    inside.length === 1 &&
    (only?.kind === "image" ||
      (only?.kind === "path" && !(only.fill && only.stroke)) ||
      (only?.kind === "text" && only.runs.length <= 1 && !only.stroke))
  );
};

const filterOf = (ctx: Ctx, push: DrawPush): string => {
  const { a, b, c, d } = ctx.getTransform().multiply(new DOMMatrix([...push.matrix]));
  const scale = Math.sqrt(Math.abs(a * d - b * c));

  return push.effects
    .map((effect) => {
      if (effect.kind === "blur") {
        return `blur(${effect.radius * scale}px)`;
      }

      if (effect.kind === "adjust") {
        return `saturate(${effect.saturate}) hue-rotate(${effect.hue}deg) brightness(${effect.brightness}) contrast(${effect.contrast})`;
      }
      const [x, y] = effect.offset;

      return `drop-shadow(${a * x + c * y}px ${b * x + d * y}px ${effect.blur * scale}px ${css(effect.rgba)})`;
    })
    .join(" ");
};

const drawOps = (ctx: Ctx, ops: ReadonlyArray<DrawOp>, fonts: ReadonlyArray<DrawFont>): void => {
  const open: Array<{
    readonly push: DrawPush;
    readonly under: Ctx;
    readonly layer?: OffscreenCanvasRenderingContext2D;
  }> = [];
  let target = ctx;

  const clipTo = (under: Ctx, push: DrawPush): void => {
    if (push.clip) {
      const clip = new Path2D();

      clip.addPath(pathOf(push.clip.contours), new DOMMatrix([...push.matrix]));
      under.clip(clip, push.clip.rule);
    }
    under.globalAlpha *= push.opacity;
    under.globalCompositeOperation = push.blend ?? "source-over";
  };

  for (const [i, op] of ops.entries()) {
    if (op.kind === "push" && direct(ops, i, op)) {
      target.save();
      clipTo(target, op);
      open.push({ push: op, under: target });
    } else if (op.kind === "push") {
      const layer = layerLike(target);

      open.push({ push: op, under: target, layer });
      target = layer;
    } else if (op.kind === "pop") {
      const frame = open.pop();

      if (!frame?.layer) {
        frame?.under.restore();
        continue;
      }
      const { push, under } = frame;
      let source = frame.layer;

      if (push.effects.length > 0) {
        const filtered = layerLike(under);

        filtered.filter = filterOf(under, push);
        composite(filtered, source);
        source = filtered;
      }

      if (push.mask) {
        const mask = layerLike(under);

        drawOps(mask, push.mask, fonts);
        source.save();
        source.globalCompositeOperation = "destination-in";
        composite(source, mask);
        source.restore();
      }
      under.save();
      clipTo(under, push);
      composite(under, source);
      under.restore();
      target = under;
    } else {
      drawOne(target, op, fonts);
    }
  }
};

/** Draws the list onto ctx under ctx's current transform (one scene unit to one unit of it). It never clears, and leaves ctx's state as it found it. Call `preload` first: an image it has not loaded is left out. */
export const drawCanvas = (ctx: Ctx, list: DrawList): void => {
  ctx.save();
  drawOps(ctx, list.ops, list.fonts);
  ctx.restore();
};
