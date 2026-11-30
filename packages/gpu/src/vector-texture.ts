import type { Scene, Scheme, Seconds } from "svjeez";
import { drawCanvas, preload } from "svjeez/canvas";
import { drawList } from "svjeez/render";
import type { DrawList } from "svjeez/render";
import { d, tgpu } from "typegpu";
import type { TgpuBindGroup, TgpuRoot, TgpuTexture } from "typegpu";
import { bucket, panelWindow, tileSize, visibleOf } from "./view.ts";
import type { Mat4, Quad, Seen, Size } from "./view.ts";

const Params = d.struct({
  /** the main texture's window on the scene, in uv: origin xy, extent zw */
  window: d.vec4f,
  /** the drawn part of the main texture over its allocation in xy, half a texel of it in zw */
  scale: d.vec4f,
  /** 1 on an axis the texture repeats along */
  repeat: d.vec2f,
});

const layout = tgpu.bindGroupLayout({
  params: { uniform: Params },
  main: { texture: d.texture2d(d.f32) },
  fallback: { texture: d.texture2d(d.f32) },
  filtering: { sampler: "filtering" },
});

// WGSL rather than a "use gpu" function, so the published package needs no build plugin to resolve it.
const sample = tgpu.fn([d.vec2f], d.vec4f)`(uv: vec2f) -> vec4f {
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  let window = layout.$.params.window;
  let scale = layout.$.params.scale;
  let repeats = layout.$.params.repeat > vec2f(0.5);
  let local = (uv - window.xy) / window.zw;
  let texel = local * scale.xy;
  let at = select(clamp(texel, scale.zw, scale.xy - scale.zw), texel, repeats);
  let toTexture = scale.xy / window.zw;
  let drawn = textureSampleGrad(layout.$.main, layout.$.filtering, at, dx * toTexture, dy * toTexture);
  let whole = textureSampleGrad(layout.$.fallback, layout.$.filtering, uv, dx, dy);
  return select(whole, drawn, all(((local >= vec2f(0)) & (local <= vec2f(1))) | repeats));
}`.$uses({ layout });

interface Common {
  /** The color scheme tokens are read in. Default light. */
  readonly scheme?: Scheme;
  /** Draws the whole scene once per scene time at this many texels on its long side, mipmapped, and ignores the camera: a baseline to compare with. */
  readonly bake?: number;
}

/** A scene shown once on a quad: a sheet on a wall, a rug on the floor. */
export interface PanelOptions extends Common {
  readonly kind: "panel";
  /** Texels on the long side of the whole-scene raster shown outside the drawn window. Default 512. */
  readonly fallback?: number;
}

/** A scene repeated over quads: wallpaper, floorboards. */
export interface TileOptions extends Common {
  readonly kind: "tile";
  /** World size of one repeat. */
  readonly tile: Size;
  /** The axes it repeats along. Default "xy". */
  readonly repeat?: "xy" | "x" | "y";
}

export type VectorTextureOptions = PanelOptions | TileOptions;

/** Where the camera is this frame. */
export interface View {
  readonly viewProjection: Mat4;
  /** The render target in pixels. */
  readonly viewport: Size;
  /** Scene time; a looping scene wraps, another holds its last frame. Default the scene's still. */
  readonly t?: Seconds;
  /** The quads showing the texture: one for a panel, every quad a tile covers. */
  readonly quads: ReadonlyArray<Quad>;
}

export interface TextureStats {
  readonly visible: boolean;
  /** Depth of the nearest visible point (Infinity when hidden): what `budget()` orders by. */
  readonly distance: number;
  readonly drawMs: number;
  readonly uploadMs: number;
  /** Texels drawn, and the allocation they were drawn into. */
  readonly size: Size;
  readonly capacity: Size;
}

export interface VectorTexture {
  /** The layout every vector texture binds with: one pipeline draws them all, switching `bindGroup`. */
  readonly layout: typeof layout;
  /** This texture's bind group. It changes when the texture regrows, so read it each frame. */
  readonly bindGroup: TgpuBindGroup;
  /**
   * The scene's premultiplied color at `uv` (0 to 1 over the scene; a tile repeats outside it), for a fragment shader.
   * It takes its own derivatives, so call it in uniform control flow.
   */
  readonly sample: typeof sample;
  /** 0.3 to 1: the share of the screen's density to draw at. `budget()` moves it. */
  quality: number;
  /** Smoothed draw and upload ms per update: what `budget()` adds up. */
  readonly cost: number;
  /** What the last update did. */
  readonly stats: TextureStats;
  /**
   * The scene drawn. Set another of the same size to show a new state of it, such as a selection: the next update
   * redraws. Its fonts and images must be loaded already, as the first scene's are; `preload` from svjeez/canvas loads
   * new ones.
   */
  scene: Scene;
  /** Redraws what the camera sees when the visible window, its density or the scene time changed, and uploads it. Call once a frame. */
  update(view: View): TextureStats;
  destroy(): void;
}

/** A canvas and the texture it uploads to. `size` is the drawn part of `capacity`. */
interface Layer {
  texture: (TgpuTexture & { usableAsSampled: true }) | undefined;
  readonly canvas: OffscreenCanvas;
  capacity: Size;
  size: Size;
  /** what the texture holds, to skip a redraw when nothing changed */
  key: string;
}

const layer = (): Layer => ({
  texture: undefined,
  canvas: new OffscreenCanvas(1, 1),
  capacity: [0, 0],
  size: [0, 0],
  key: "",
});

/**
 * A texture of `scene` that stays sharp at any distance and angle. A panel draws only the part of the scene on screen, at
 * the screen's density, over a whole-scene fallback; a tile draws one repeat at the density of its nearest visible point.
 * Both redraw only when that changes. Resolves once the scene's fonts and images are loaded.
 */
export const vectorTexture = async (
  root: TgpuRoot,
  scene: Scene,
  options: VectorTextureOptions,
): Promise<VectorTexture> => {
  const scheme = options.scheme ?? "light";
  const first = drawList(scene, scene.still ?? 0, { scheme });
  await preload(first);
  const maxTexture = root.device.limits.maxTextureDimension2D;
  const aspect = scene.size[0] / scene.size[1];
  const repeat = options.kind === "tile" ? (options.repeat ?? "xy") : "";
  const sized = (long: number): Size =>
    aspect >= 1
      ? [long, Math.max(1, Math.round(long / aspect))]
      : [Math.max(1, Math.round(long * aspect)), long];
  const main = layer();
  const fallback = layer();
  const params = root.createBuffer(Params).$usage("uniform");
  const filtering = root.createSampler({
    addressModeU: repeat.includes("x") ? "repeat" : "clamp-to-edge",
    addressModeV: repeat.includes("y") ? "repeat" : "clamp-to-edge",
    magFilter: "linear",
    minFilter: "linear",
    mipmapFilter: "linear",
    maxAnisotropy: 16,
  });

  /**
   * Draws the scene's uv `window` into `into` at `size` texels and uploads it, regrowing the texture only when its
   * allocation changes: exactly `size` when `exact`, else the size bucket. Returns [draw ms, upload ms].
   */
  const paint = (
    into: Layer,
    list: DrawList,
    part: ReadonlyArray<number>,
    size: Size,
    exact: boolean,
  ): readonly [number, number] => {
    const capacity = exact ? size : bucket(size, maxTexture);
    const start = performance.now();

    if (!into.texture || into.capacity[0] !== capacity[0] || into.capacity[1] !== capacity[1]) {
      into.texture?.destroy();
      into.texture = root
        .createTexture({
          size: capacity,
          format: "rgba8unorm",
          mipLevelCount: exact ? Math.floor(Math.log2(Math.max(...capacity))) + 1 : 1,
        })
        .$usage("sampled", "render");
      into.capacity = capacity;
      into.canvas.width = capacity[0];
      into.canvas.height = capacity[1];
    }

    into.size = size;
    const [u, v, du, dv] = part;
    const sx = size[0] / ((du ?? 1) * scene.size[0]);
    const sy = size[1] / ((dv ?? 1) * scene.size[1]);
    const ctx = into.canvas.getContext("2d");

    if (!ctx) {
      throw new Error("vectorTexture needs OffscreenCanvas 2D.");
    }

    // The canvas is reused while its allocation holds, so its state persists: a clip left in place would intersect
    // every later one and keep the smallest window ever drawn. save/restore scopes this draw's clip.
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size[0], size[1]);
    ctx.beginPath();
    ctx.rect(0, 0, size[0], size[1]);
    ctx.clip();
    ctx.setTransform(sx, 0, 0, sy, -(u ?? 0) * scene.size[0] * sx, -(v ?? 0) * scene.size[1] * sy);
    drawCanvas(ctx, list);
    ctx.restore();
    const drawn = performance.now();
    root.device.queue.copyExternalImageToTexture(
      { source: into.canvas },
      { texture: root.unwrap(into.texture), premultipliedAlpha: true },
      [size[0], size[1]],
    );

    if (exact) {
      into.texture.generateMipmaps();
    }

    return [drawn - start, performance.now() - drawn];
  };

  // Something to bind before the first update: the fallback (a panel) or a first tile, shown through a whole-scene window.
  if (options.bake !== undefined) {
    paint(main, first, [0, 0, 1, 1], sized(options.bake), true);
  } else if (options.kind === "panel") {
    paint(fallback, first, [0, 0, 1, 1], sized(options.fallback ?? 512), true);
  } else {
    paint(main, first, [0, 0, 1, 1], [256, Math.max(16, Math.round(256 / aspect))], true);
  }

  let current = scene;
  let shown = main.texture ? main : fallback;
  let cost = 0;
  let group: { readonly of: ReadonlyArray<unknown>; readonly value: TgpuBindGroup } | undefined;
  let stats: TextureStats = {
    visible: false,
    distance: Infinity,
    drawMs: 0,
    uploadMs: 0,
    size: shown.size,
    capacity: shown.capacity,
  };

  /** The window the shader maps uv through, onto the drawn part of whichever layer is shown. */
  let part: ReadonlyArray<number> = [0, 0, 1, 1];
  const bind = (window: ReadonlyArray<number>) => {
    const [cw, ch] = shown.size;
    const [kw, kh] = shown.capacity;
    params.write({
      window: d.vec4f(window[0] ?? 0, window[1] ?? 0, window[2] ?? 1, window[3] ?? 1),
      scale: d.vec4f(cw / kw, ch / kh, 0.5 / kw, 0.5 / kh),
      repeat: d.vec2f(repeat.includes("x") ? 1 : 0, repeat.includes("y") ? 1 : 0),
    });
  };

  const texture: VectorTexture = {
    layout,
    sample,
    quality: 1,
    get cost() {
      return cost;
    },
    get stats() {
      return stats;
    },
    get scene() {
      return current;
    },
    set scene(next) {
      if (next.size[0] !== scene.size[0] || next.size[1] !== scene.size[1]) {
        throw new Error(
          `A vector texture's scene keeps its size: this one is ${scene.size.join(" x ")}, not ${next.size.join(" x ")}.`,
        );
      }

      current = next;
      main.key = "";
      fallback.key = "";
    },
    get bindGroup() {
      const whole = fallback.texture ?? shown.texture;

      if (!shown.texture || !whole) {
        throw new Error("This vector texture was destroyed.");
      }

      if (group?.of[0] !== shown.texture || group.of[1] !== whole) {
        group = {
          of: [shown.texture, whole],
          value: root.createBindGroup(layout, {
            params,
            main: shown.texture,
            fallback: whole,
            filtering,
          }),
        };
      }

      return group.value;
    },
    update: (view) => {
      const t =
        view.t === undefined
          ? (current.still ?? 0)
          : current.loop && current.duration > 0
            ? view.t % current.duration
            : Math.min(view.t, current.duration);
      const seen = view.quads.flatMap((quad) => {
        const visible = visibleOf(quad, view.viewProjection, view.viewport);

        return visible ? [{ quad, visible }] : [];
      });
      const near = seen.reduce<{ readonly quad: Quad; readonly visible: Seen } | undefined>(
        (best, one) => (best && best.visible.depth <= one.visible.depth ? best : one),
        undefined,
      );
      let list: DrawList | undefined;
      const listed = () => (list ??= drawList(current, t, { scheme }));
      let ms: readonly [number, number] = [0, 0];
      const add = (more: readonly [number, number]) => {
        ms = [ms[0] + more[0], ms[1] + more[1]];
      };

      if (near) {
        if (options.bake !== undefined) {
          if (main.key !== String(t)) {
            add(paint(main, listed(), [0, 0, 1, 1], main.size, true));
            main.key = String(t);
          }
        } else if (options.kind === "tile") {
          const size = tileSize(
            near.visible,
            near.quad.size,
            options.tile,
            aspect,
            texture.quality,
            maxTexture,
          );
          const key = [t, ...size].join();

          if (main.key !== key) {
            add(paint(main, listed(), [0, 0, 1, 1], size, true));
            main.key = key;
          }
        } else {
          const next = panelWindow(near.visible, view.viewport, texture.quality, maxTexture);
          const key = [t, ...next.window.map((x) => x.toFixed(5)), ...next.size].join();

          if (main.key !== key) {
            add(paint(main, listed(), next.window, next.size, false));
            main.key = key;
          }

          part = next.window;

          // the fallback shows outside the window for the frames until the window catches up; four redraws a second
          if (fallback.key !== String(Math.floor(t * 4))) {
            add(paint(fallback, listed(), [0, 0, 1, 1], fallback.size, true));
            fallback.key = String(Math.floor(t * 4));
          }
        }

        shown = main;
        bind(part);
      }

      cost += (ms[0] + ms[1] - cost) * 0.15;
      stats = {
        visible: near !== undefined,
        distance: near?.visible.depth ?? Infinity,
        drawMs: ms[0],
        uploadMs: ms[1],
        size: shown.size,
        capacity: shown.capacity,
      };

      return stats;
    },
    destroy: () => {
      main.texture?.destroy();
      fallback.texture?.destroy();
      main.texture = undefined;
      fallback.texture = undefined;
      params.destroy();
    },
  };

  bind(part);

  return texture;
};
