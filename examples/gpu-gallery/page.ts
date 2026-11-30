/**
 * A small 3D gallery of svjeez scenes on TypeGPU and @typegpu/kit, textured through @svjeez/gpu. Each sheet hangs as a
 * panel in one of two modes: "adaptive" (only the part on screen, at screen density) or "baked-1024" (the whole sheet at
 * 1024, mipmapped). The room's floor, walls, wainscot and ceiling are svjeez tiles, and its rugs lie on the floor as
 * unframed panels. The camera, room, meshes and controls live here; the textures come from the package.
 *
 * Three sheets answer the pointer: the panel under it (or under the crosshair) is picked with uvAt, the node under it
 * in the scene with svjeez's hitTest, and a click or the wheel rebuilds that sheet's scene from its new state, which
 * animates the change on its own timeline. Only that panel redraws.
 */
import { budget, uvAt, vectorTexture } from "@svjeez/gpu";
import type { VectorTexture } from "@svjeez/gpu";
import { custom, toClip } from "@typegpu/kit/cameras";
import { animate, create } from "@typegpu/kit/frames";
import { meshes } from "@typegpu/kit/geometry";
import { surface } from "@typegpu/kit/web";
import type { Scene, Seconds } from "svjeez";
import { drawCanvas } from "svjeez/canvas";
import { drawList, hitTest } from "svjeez/render";
import { d, std, tgpu } from "typegpu";
import type { TgpuBindGroup } from "typegpu";
import { mat4, vec3 } from "wgpu-matrix";
import { required } from "../required.ts";
import blueprint from "./sheets/blueprint.ts";
import dashboard, { needlesAt, TOP } from "./sheets/dashboard.ts";
import type { Drive } from "./sheets/dashboard.ts";
import departures from "./sheets/departures.ts";
import type { Board } from "./sheets/departures.ts";
import map from "./sheets/map.ts";
import type { Pick } from "./sheets/map.ts";
import poster from "./sheets/poster.ts";
import ceiling from "./surfaces/ceiling.ts";
import floor from "./surfaces/floor.ts";
import phulkari from "./surfaces/rug-phulkari.ts";
import runner from "./surfaces/rug-runner.ts";
import wainscot from "./surfaces/wainscot.ts";
import wall from "./surfaces/wall.ts";

type Mode = "baked-1024" | "adaptive";
type Vec3 = [number, number, number];

const FOV = 1;
const NEAR = 0.05;
const params = new URLSearchParams(location.search);
/** draw+upload ms per frame before distant textures get coarser; ?budget=2 to watch it work */
const BUDGET_MS = Number(params.get("budget") ?? 8);
const PAPER = [0.98, 0.975, 0.96] as const;

/**
 * A sheet that answers the pointer. Its scene is `build(state)`, rebuilt when a handler returns a new state; the frame
 * loop hands it to the sheet's textures. Handlers get the key path hitTest found under the pointer (undefined off the
 * sheet's nodes) and the scene time, and return the state unchanged when nothing changed.
 */
const live = <S extends { readonly change?: unknown }>(
  build: (state: S) => Scene,
  initial: S,
  handlers: {
    readonly hint: string;
    readonly hover?: (state: S, key: string | undefined) => S;
    readonly click?: (state: S, key: string | undefined, t: Seconds) => S;
    readonly wheel?: (state: S, steps: number, t: Seconds) => S;
  },
) => {
  let state = initial;
  let scene = build(state);
  let changedAt = 0;
  const set = (next: S) => {
    if (next !== state) {
      changedAt = next.change === state.change ? changedAt : performance.now();
      state = next;
      scene = build(state);
    }
  };
  const { hover, click, wheel } = handlers;

  return {
    hint: handlers.hint,
    get scene() {
      return scene;
    },
    hover: (key: string | undefined) => hover && set(hover(state, key)),
    click: (key: string | undefined, t: Seconds) => click && set(click(state, key, t)),
    wheel: wheel && ((steps: number, t: Seconds) => set(wheel(state, steps, t))),
    /** Drops a change once it has played, so the scene doesn't replay it a loop later. */
    settle: () => {
      if (state.change !== undefined && performance.now() - changedAt > 1500) {
        set({ ...state, change: undefined });
      }
    },
  };
};

const rowOf = (key: string | undefined) => {
  const row = key?.match(/^row-(\d+)/)?.[1];

  return row === undefined ? undefined : Number(row);
};
const stationOf = (key: string | undefined) => key?.match(/^station-([^/]+)/)?.[1];

const board = live<Board>(
  departures,
  {},
  {
    hint: "hover the flights, click one for its gate and boarding",
    hover: (state, key) => (rowOf(key) === state.hover ? state : { ...state, hover: rowOf(key) }),
    click: (state, key, t) => {
      // a click on the detail strip keeps it; on a row picks it, again drops it; elsewhere clears
      const row = rowOf(key);
      const selected = key?.startsWith("detail")
        ? state.selected
        : row === state.selected
          ? undefined
          : row;

      return selected === state.selected
        ? state
        : { ...state, selected, change: { from: state.selected, at: t } };
    },
  },
);
const cluster = live<Drive>(
  dashboard,
  {},
  {
    hint: "wheel or +/- for throttle",
    wheel: (state, steps, t) => {
      const now = needlesAt(state, t);
      const throttle = Math.max(0, Math.min(1, (state.throttle ?? now.speed / TOP) + steps * 0.05));

      return throttle === state.throttle ? state : { throttle, change: { ...now, at: t } };
    },
  },
);
const metro = live<Pick>(
  map,
  {},
  {
    hint: "click a station to light its lines, empty map to clear",
    hover: (state, key) =>
      stationOf(key) === state.hover ? state : { ...state, hover: stationOf(key) },
    click: (state, key, t) => {
      const station = key?.startsWith("card") ? state.station : stationOf(key);

      return station === state.station
        ? state
        : { ...state, station, change: { from: state.station, at: t } };
    },
  },
);

const SHEETS: ReadonlyArray<{
  readonly name: string;
  readonly title: string;
  readonly scene: Scene;
  readonly live?: ReturnType<typeof live>;
}> = [
  { name: "departures", title: "Departures board", scene: board.scene, live: board },
  { name: "blueprint", title: "Gear train blueprint", scene: blueprint },
  { name: "dashboard", title: "Instrument cluster", scene: cluster.scene, live: cluster },
  { name: "poster", title: "Festival poster", scene: poster },
  { name: "map", title: "Transit map", scene: metro.scene, live: metro },
];

const RUGS: ReadonlyArray<{ readonly name: string; readonly scene: Scene }> = [
  { name: "rug-phulkari", scene: phulkari },
  { name: "rug-runner", scene: runner },
];

/** Where a panel hangs: its centre, facing (yaw about +y, then tilt about x; 0,0 faces +z), and size. */
const SLOTS: ReadonlyArray<{
  center: Vec3;
  yaw: number;
  tilt: number;
  height: number;
  maxWidth: number;
  hang?: boolean;
  stand?: boolean;
}> = [
  { center: [0, 3.8, -11.86], yaw: 0, tilt: 0, height: 4.8, maxWidth: 15 },
  { center: [-4.4, 1.32, -1.2], yaw: 0.45, tilt: -0.62, height: 0.75, maxWidth: 1.3, stand: true },
  { center: [4.6, 4.3, -4.2], yaw: -0.5, tilt: 0, height: 1.9, maxWidth: 3.4, hang: true },
  { center: [-9.86, 2.9, -4.5], yaw: Math.PI / 2, tilt: 0, height: 2.6, maxWidth: 6.5 },
  { center: [9.86, 2.6, 2.5], yaw: -Math.PI / 2, tilt: 0, height: 2.1, maxWidth: 5.5 },
];

/** Floor regions for rugs: centre and room along x and z; the first rug sits mid-room, the second runs toward the far wall. */
const RUG_SPOTS: ReadonlyArray<{ center: Vec3; x: number; z: number }> = [
  { center: [0, 0.006, -5.6], x: 6, z: 4.6 },
  { center: [0, 0.006, 7], x: 2.4, z: 7.6 },
];

const ROOM = { x: 10, z: 12, y: 7 } as const;
const WAINSCOT = 1.1;

const modelOf = (center: Vec3, yaw: number, tilt: number) => {
  const model = mat4.translation(center);
  mat4.rotateY(model, yaw, model);
  mat4.rotateX(model, tilt, model);

  return model;
};

// ---------------------------------------------------------------- GPU

const root = await tgpu.init();
const canvas = required(document.querySelector<HTMLCanvasElement>("#view"));
const screen = surface(root, canvas);
const view = custom(root);

/** A panel's two textures, one per mode; the active one is updated and drawn. */
const both = async (scene: Scene) => ({
  adaptive: await vectorTexture(root, scene, { kind: "panel" }),
  "baked-1024": await vectorTexture(root, scene, { kind: "panel", bake: 1024 }),
});

const sheets = await Promise.all(
  SHEETS.slice(0, SLOTS.length).map(async (entry, i) => {
    const slot = required(SLOTS[i]);
    const aspect = entry.scene.size[0] / entry.scene.size[1];
    const width = Math.min(slot.height * aspect, slot.maxWidth);
    const model = modelOf(slot.center, slot.yaw, slot.tilt);

    return {
      ...entry,
      slot,
      rug: false,
      model,
      size: [width, width / aspect] as const,
      normal: vec3.transformMat4Upper3x3([0, 0, 1], model),
      textures: await both(entry.scene),
    };
  }),
);

const rugs = await Promise.all(
  RUGS.map(async (entry, i) => {
    const spot = required(RUG_SPOTS[i]);
    const aspect = entry.scene.size[0] / entry.scene.size[1];
    // long side along the longer floor region side; tilt -pi/2 lays the quad face up, sheet top toward -z
    const along = spot.z > spot.x === aspect >= 1;
    const width = along ? Math.min(spot.z, spot.x * aspect) : Math.min(spot.x, spot.z * aspect);

    return {
      ...entry,
      title: entry.name,
      rug: true,
      model: modelOf(spot.center, along ? Math.PI / 2 : 0, -Math.PI / 2),
      size: [width, width / aspect] as const,
      textures: await both(entry.scene),
    };
  }),
);

/** Everything drawn as a panel. */
const panels = [...sheets, ...rugs];

/** The quads a wall-height band covers: the four walls from y0 to y1. */
const walls = (y0: number, y1: number) =>
  (
    [
      [[0, (y0 + y1) / 2, -ROOM.z], 0, 2 * ROOM.x],
      [[0, (y0 + y1) / 2, ROOM.z], Math.PI, 2 * ROOM.x],
      [[-ROOM.x, (y0 + y1) / 2, 0], Math.PI / 2, 2 * ROOM.z],
      [[ROOM.x, (y0 + y1) / 2, 0], -Math.PI / 2, 2 * ROOM.z],
    ] as const
  ).map(([center, yaw, width]) => ({
    model: modelOf([...center], yaw, 0),
    size: [width, y1 - y0] as const,
  }));

const TILES = [
  {
    name: "floor",
    scene: floor,
    tile: [1.2, 1.2],
    repeat: "xy",
    quads: [{ model: modelOf([0, 0, 0], 0, -Math.PI / 2), size: [2 * ROOM.x, 2 * ROOM.z] }],
  },
  {
    name: "wall",
    scene: wall,
    tile: [2, 2],
    repeat: "xy",
    quads: walls(WAINSCOT, ROOM.y),
  },
  {
    name: "wainscot",
    scene: wainscot,
    tile: [WAINSCOT * (wainscot.size[0] / wainscot.size[1]), WAINSCOT],
    repeat: "x",
    quads: walls(0, WAINSCOT),
  },
  {
    name: "ceiling",
    scene: ceiling,
    tile: [2, 2],
    repeat: "xy",
    quads: [{ model: modelOf([0, ROOM.y, 0], 0, Math.PI / 2), size: [2 * ROOM.x, 2 * ROOM.z] }],
  },
] as const;

const tiles = await Promise.all(
  TILES.map(async (entry) => ({
    ...entry,
    textures: {
      adaptive: await vectorTexture(root, entry.scene, {
        kind: "tile",
        tile: entry.tile,
        repeat: entry.repeat,
      }),
      "baked-1024": await vectorTexture(root, entry.scene, {
        kind: "tile",
        tile: entry.tile,
        repeat: entry.repeat,
        bake: 1024,
      }),
    },
  })),
);

// Solid boxes: frames, props, trim. color.w picks a material: 1 plain, 3 emissive.
const boxes: Array<{ model: Float32Array; color: [number, number, number, number] }> = [];
const addBox = (center: Vec3, size: Vec3, color: [number, number, number, number], yaw = 0) => {
  const model = modelOf(center, yaw, 0);
  mat4.scale(model, size, model);
  boxes.push({ model, color });
};

// a dado rail where wainscot meets wall, and a skirting board
for (const [x, z, w, dz] of [
  [-9.98, 0, 0.05, 24],
  [9.98, 0, 0.05, 24],
  [0, -11.98, 20, 0.05],
  [0, 11.98, 20, 0.05],
] as const) {
  addBox([x, WAINSCOT, z], [w, 0.05, dz], [0.34, 0.3, 0.27, 1]);
}

for (const [x, z, w, dz] of [
  [-9.98, 0, 0.06, 24],
  [9.98, 0, 0.06, 24],
  [0, -11.98, 20, 0.06],
  [0, 11.98, 20, 0.06],
] as const) {
  addBox([x, 0.09, z], [w, 0.18, dz], [0.3, 0.28, 0.27, 1]);
}

for (const [x, z] of [
  [-5, -6],
  [5, -6],
  [-5, 4],
  [5, 4],
] as const) {
  addBox([x, 6.97, z], [2.6, 0.06, 0.5], [1, 0.95, 0.85, 3]);
}

addBox([0, 0.23, 1.6], [3.2, 0.46, 0.9], [0.32, 0.25, 0.2, 1]);

/** Each sheet's frame, by its index in `boxes`: the hovered one glows. */
const frames: Array<number> = [];

for (const sheet of sheets) {
  const [width, height] = sheet.size;
  frames.push(boxes.length);
  const frame = mat4.translate(sheet.model, [0, 0, -0.04]);
  mat4.scale(frame, [width + 0.08, height + 0.08, 0.07], frame);
  boxes.push({ model: frame, color: [0.17, 0.15, 0.14, 1] });

  if (sheet.slot.hang) {
    for (const side of [-1, 1]) {
      const [x = 0, y = 0, z = 0] = vec3.transformMat4(
        [side * width * 0.4, height / 2, -0.04],
        sheet.model,
      );
      addBox([x, (y + 7) / 2, z], [0.015, 7 - y, 0.015], [0.25, 0.25, 0.25, 1]);
    }
  }

  if (sheet.slot.stand) {
    const [x = 0, y = 0, z = 0] = vec3.transformMat4([0, -height / 2, -0.12], sheet.model);
    addBox(
      [x, y / 2, z],
      [Math.min(width, 0.9) * 0.7, y, 0.35],
      [0.3, 0.24, 0.19, 1],
      sheet.slot.yaw,
    );
  }
}

const Globals = d.struct({
  resolution: d.vec2f,
  /** the solid to outline: the hovered sheet's frame, or -1 */
  hover: d.i32,
});
const Solid = d.struct({ model: d.mat4x4f, color: d.vec4f });
const Panel = d.struct({
  model: d.mat4x4f,
  size: d.vec2f,
  /** 1 for a rug, lit like the floor and cut out; 0 for a hung sheet, nearly unlit like a print */
  lit: d.f32,
});
const Tiled = d.struct({ model: d.mat4x4f, size: d.vec2f, repeats: d.vec2f });

const globals = root.createUniform(Globals);
const box = meshes.unindexed(meshes.box());
const solids = root.createReadonly(
  d.arrayOf(Solid, boxes.length),
  boxes.map((b) => ({ model: mat4.copy(b.model, d.mat4x4f()), color: d.vec4f(...b.color) })),
);
const panelLayout = tgpu.bindGroupLayout({ panel: { uniform: Panel } });
const tileLayout = tgpu.bindGroupLayout({ tiled: { uniform: Tiled } });
// every vector texture shares one layout and one sample function; bind groups pick the texture
const { sample } = required(panels[0]).textures.adaptive;
const quad = tgpu.const(d.arrayOf(d.vec2f, 6), [
  d.vec2f(0, 0),
  d.vec2f(0, 1),
  d.vec2f(1, 1),
  d.vec2f(0, 0),
  d.vec2f(1, 1),
  d.vec2f(1, 0),
]);

const lampAt = (world: d.v3f, normal: d.v3f, at: d.v3f) => {
  "use gpu";
  const to = std.sub(at, world);
  const distance = std.length(to);
  const lambert = std.max(std.dot(normal, std.div(to, distance)), 0);
  return std.mul(d.vec3f(1, 0.87, 0.7), (lambert * 16) / (distance * distance + 8));
};

const lightAt = (world: d.v3f, normal: d.v3f) => {
  "use gpu";
  const hemi = std.mix(d.vec3f(0.3, 0.28, 0.27), d.vec3f(0.58, 0.6, 0.64), normal.y * 0.5 + 0.5);
  const sun = std.mul(
    d.vec3f(1, 0.95, 0.86),
    std.max(std.dot(normal, std.normalize(d.vec3f(0.3, 0.85, 0.42))), 0) * 0.3,
  );
  const lamps = std.add(
    lampAt(world, normal, d.vec3f(-5, 6.6, -6)),
    lampAt(world, normal, d.vec3f(5, 6.6, 4)),
  );
  return std.add(std.add(hemi, sun), std.add(lamps, lampAt(world, normal, d.vec3f(0, 6.6, -9))));
};

const vignetteAt = (position: d.v4f) => {
  "use gpu";
  const p = std.sub(std.div(position.xy, globals.$.resolution), d.vec2f(0.5));
  return 1 - std.dot(p, p) * 0.3;
};

const solidVertex = tgpu.vertexFn({
  in: { vertexIndex: d.builtin.vertexIndex, instanceIndex: d.builtin.instanceIndex },
  out: { position: d.builtin.position, normal: d.vec3f, world: d.vec3f, color: d.vec4f },
})(({ vertexIndex, instanceIndex }) => {
  "use gpu";
  // oxlint-disable-next-line typescript/no-non-null-assertion -- one instance per solid: the index is in range
  const solid = solids.$[instanceIndex]!;
  const corner = box.vertexAt(vertexIndex);
  const world = std.mul(solid.model, d.vec4f(corner.position, 1)).xyz;
  const normal = std.normalize(std.mul(solid.model, d.vec4f(corner.normal, 0)).xyz);
  // the hovered frame turns a warm emissive brass
  const glow = d.vec4f(std.mix(solid.color.xyz, d.vec3f(1, 0.78, 0.42), 0.5), 3);
  const color = std.select(d.vec4f(solid.color), glow, d.i32(instanceIndex) === globals.$.hover);
  return { position: toClip(world), normal, world, color };
});

const solidFragment = tgpu.fragmentFn({
  in: { position: d.builtin.position, normal: d.vec3f, world: d.vec3f, color: d.vec4f },
  out: d.vec4f,
})(({ position, normal, world, color }) => {
  "use gpu";
  const vignette = vignetteAt(position);

  if (color.w > 2.5) {
    return d.vec4f(std.mul(color.xyz, vignette), 1);
  }

  const lit = std.mul(color.xyz, lightAt(world, normal));
  return d.vec4f(std.mul(lit, vignette), 1);
});

const panelVertex = tgpu.vertexFn({
  in: { vertexIndex: d.builtin.vertexIndex },
  out: { position: d.builtin.position, uv: d.vec2f, world: d.vec3f, normal: d.vec3f },
})(({ vertexIndex }) => {
  "use gpu";
  const panel = panelLayout.$.panel;
  // oxlint-disable-next-line typescript/no-non-null-assertion -- six vertices, six corners
  const uv = d.vec2f(quad.$[vertexIndex]!);
  const local = d.vec4f((uv.x - 0.5) * panel.size.x, (0.5 - uv.y) * panel.size.y, 0, 1);
  const world = std.mul(panel.model, local).xyz;
  const normal = std.normalize(std.mul(panel.model, d.vec4f(0, 0, 1, 0)).xyz);
  return { position: toClip(world), uv, world, normal };
});

const panelFragment = tgpu.fragmentFn({
  in: { position: d.builtin.position, uv: d.vec2f, world: d.vec3f, normal: d.vec3f },
  out: d.vec4f,
})(({ position, uv, world, normal }) => {
  "use gpu";
  const texel = sample(uv);
  // a sheet is printed on paper; a rug is cut out: its transparent texels show the floor through
  // (premultiplied output, blended one / one-minus-src-alpha)
  const rug = panelLayout.$.panel.lit > 0.5;
  const ink = std.select(
    std.add(texel.xyz, std.mul(d.vec3f(PAPER[0], PAPER[1], PAPER[2]), 1 - texel.w)),
    texel.xyz,
    rug,
  );
  const print = std.clamp(
    std.add(std.mul(lightAt(world, normal), 0.12), d.vec3f(0.9)),
    d.vec3f(0),
    d.vec3f(1.04),
  );
  const light = std.select(print, lightAt(world, normal), rug);
  return d.vec4f(std.mul(std.mul(ink, light), vignetteAt(position)), std.select(1, texel.w, rug));
});

const tileVertex = tgpu.vertexFn({
  in: { vertexIndex: d.builtin.vertexIndex },
  out: { position: d.builtin.position, uv: d.vec2f, world: d.vec3f, normal: d.vec3f },
})(({ vertexIndex }) => {
  "use gpu";
  const tiled = tileLayout.$.tiled;
  // oxlint-disable-next-line typescript/no-non-null-assertion -- six vertices, six corners
  const corner = d.vec2f(quad.$[vertexIndex]!);
  const local = d.vec4f((corner.x - 0.5) * tiled.size.x, (0.5 - corner.y) * tiled.size.y, 0, 1);
  const world = std.mul(tiled.model, local).xyz;
  const normal = std.normalize(std.mul(tiled.model, d.vec4f(0, 0, 1, 0)).xyz);
  return { position: toClip(world), uv: std.mul(corner, tiled.repeats), world, normal };
});

const tileFragment = tgpu.fragmentFn({
  in: { position: d.builtin.position, uv: d.vec2f, world: d.vec3f, normal: d.vec3f },
  out: d.vec4f,
})(({ position, uv, world, normal }) => {
  "use gpu";
  const texel = sample(uv);
  const albedo = std.add(texel.xyz, std.mul(d.vec3f(PAPER[0], PAPER[1], PAPER[2]), 1 - texel.w));
  return d.vec4f(std.mul(std.mul(albedo, lightAt(world, normal)), vignetteAt(position)), 1);
});

const depthStencil = {
  format: "depth24plus",
  depthWriteEnabled: true,
  depthCompare: "less",
} as const;
const solidPipeline = root.pipe(view.inject()).createRenderPipeline({
  vertex: solidVertex,
  fragment: solidFragment,
  targets: { format: screen.format },
  depthStencil,
  primitive: { cullMode: "back" },
});
const premultiplied = { srcFactor: "one", dstFactor: "one-minus-src-alpha" } as const;
const panelPipeline = root.pipe(view.inject()).createRenderPipeline({
  vertex: panelVertex,
  fragment: panelFragment,
  targets: { format: screen.format, blend: { color: premultiplied, alpha: premultiplied } },
  depthStencil,
  primitive: { cullMode: "back" },
});
const tilePipeline = root.pipe(view.inject()).createRenderPipeline({
  vertex: tileVertex,
  fragment: tileFragment,
  targets: { format: screen.format },
  depthStencil,
  primitive: { cullMode: "back" },
});
const panelGroups: Array<TgpuBindGroup> = panels.map((panel) =>
  root.createBindGroup(panelLayout, {
    panel: root.createUniform(Panel, {
      model: mat4.copy(panel.model, d.mat4x4f()),
      size: d.vec2f(...panel.size),
      lit: panel.rug ? 1 : 0,
    }),
  }),
);
const tileGroups: Array<Array<TgpuBindGroup>> = tiles.map((tile) =>
  tile.quads.map((q) =>
    root.createBindGroup(tileLayout, {
      tiled: root.createUniform(Tiled, {
        model: mat4.copy(q.model, d.mat4x4f()),
        size: d.vec2f(...q.size),
        repeats: d.vec2f(q.size[0] / tile.tile[0], q.size[1] / tile.tile[1]),
      }),
    }),
  ),
);

// ---------------------------------------------------------------- camera and input

const eye: Vec3 = [0, 2.2, 10.6];
let yaw = 0;
let pitch = -0.04;
const velocity: Vec3 = [0, 0, 0];
const held = new Set<string>();
let flight:
  | { from: [Vec3, number, number]; to: [Vec3, number, number]; start: number; duration: number }
  | undefined;
let mode: Mode = params.get("mode") === "baked-1024" ? "baked-1024" : "adaptive";
let paused = false;
let animTime = 0;
let magnifier = false;
/** The mouse over the canvas in CSS pixels, undefined off it; picking follows it unless dragging, else the crosshair. */
let mouse: [number, number] | undefined;
let dragging = false;
let dragged = 0;
/** A click not yet handled, where it was made (CSS pixels); wheel steps and +/- presses on the hovered sheet, summed. */
let clicked: [number, number] | undefined;
let steps = 0;
/** The sheet under the pointer this frame, and its node: what clicks and the wheel go to. */
let hovered:
  | { readonly sheet: number; readonly key: string | undefined; readonly t: Seconds }
  | undefined;
let lastHit:
  | {
      readonly scene: Scene;
      readonly point: readonly [number, number];
      readonly key: string | undefined;
    }
  | undefined;

const forwardOf = (y: number, p: number): Vec3 => [
  -Math.sin(y) * Math.cos(p),
  Math.sin(p),
  -Math.cos(y) * Math.cos(p),
];

/** Where to stand to see sheet i fill most of the view; closeness < 1 steps nearer. */
const poseFor = (i: number, closeness = 1): [Vec3, number, number] => {
  const sheet = required(sheets[i]);
  const [width, height] = sheet.size;
  const fit = Math.max(height, width / (screen.width / screen.height)) / 2 / Math.tan(FOV / 2);
  const distance = fit * 1.12 * closeness;
  const [nx = 0, ny = 0, nz = 0] = sheet.normal;
  const [cx, cy, cz] = sheet.slot.center;
  return [
    [cx + nx * distance, cy + ny * distance, cz + nz * distance],
    Math.atan2(nx, nz),
    Math.asin(-ny),
  ];
};
const OVERVIEW: [Vec3, number, number] = [[0, 2.2, 10.6], 0, -0.04];

const flyTo = (to: [Vec3, number, number], instant = false) => {
  velocity.fill(0);

  if (instant) {
    eye.splice(0, 3, ...to[0]);
    yaw = to[1];
    pitch = to[2];
    flight = undefined;
    return;
  }

  // turn the short way round
  const turn = ((((to[1] - yaw) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  flight = {
    from: [[...eye], yaw, pitch],
    to: [to[0], yaw + turn, to[2]],
    start: performance.now(),
    duration: 1300,
  };
};

const modeSelect = required(document.querySelector<HTMLSelectElement>("#mode"));
modeSelect.value = mode;
modeSelect.addEventListener("change", () => {
  mode = modeSelect.value === "baked-1024" ? "baked-1024" : "adaptive";
  modeSelect.blur();
});

window.addEventListener("keydown", (event) => {
  if (event.target === modeSelect) {
    return;
  }

  held.add(event.code);

  if (event.code === "Space") {
    paused = !paused;
    event.preventDefault();
  } else if (event.code === "KeyM") {
    magnifier = !magnifier;
  } else if (/^(Equal|Minus|NumpadAdd|NumpadSubtract)$/.test(event.code)) {
    steps += event.code === "Equal" || event.code === "NumpadAdd" ? 1 : -1;
  } else if (event.code === "Digit0") {
    flyTo(OVERVIEW);
  } else if (/^Digit[1-9]$/.test(event.code) && Number(event.code.slice(5)) <= sheets.length) {
    flyTo(poseFor(Number(event.code.slice(5)) - 1));
  }
});
window.addEventListener("keyup", (event) => held.delete(event.code));
window.addEventListener("blur", () => held.clear());
canvas.addEventListener("pointerdown", (event) => {
  canvas.setPointerCapture(event.pointerId);
  flight = undefined;
  dragging = true;
  dragged = 0;
});
canvas.addEventListener("pointermove", (event) => {
  mouse = [event.offsetX, event.offsetY];

  if (event.buttons) {
    dragged += Math.abs(event.movementX) + Math.abs(event.movementY);
    yaw -= event.movementX * 0.0035;
    pitch = Math.max(-1.45, Math.min(1.45, pitch - event.movementY * 0.0035));
  }
});
canvas.addEventListener("pointerup", (event) => {
  mouse = [event.offsetX, event.offsetY];
  dragging = false;
  // a press that barely moved the view is a click, handled where it was made even if the mouse moves on before a frame
  clicked = dragged < 6 ? [event.offsetX, event.offsetY] : clicked;
});
canvas.addEventListener("pointerleave", () => {
  mouse = undefined;
});
canvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();

    // over a sheet that takes the wheel it turns that sheet's dial instead of moving
    if (hovered && sheets[hovered.sheet]?.live?.wheel) {
      steps -= event.deltaY / 100;
      return;
    }

    flight = undefined;
    vec3.addScaled(
      velocity,
      forwardOf(yaw, pitch),
      -event.deltaY * 0.012 * (event.shiftKey ? 3 : 1),
      velocity,
    );
  },
  { passive: false },
);

const moveCamera = (dt: number) => {
  if (flight) {
    const k = Math.min(1, (performance.now() - flight.start) / flight.duration);
    const s = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    const [from, to] = [flight.from, flight.to];

    for (let i = 0; i < 3; i++) {
      eye[i] = (from[0][i] ?? 0) + ((to[0][i] ?? 0) - (from[0][i] ?? 0)) * s;
    }

    yaw = from[1] + (to[1] - from[1]) * s;
    pitch = from[2] + (to[2] - from[2]) * s;

    if (k === 1) {
      flight = undefined;
    }

    return;
  }

  const f = forwardOf(yaw, pitch);
  const right: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const wish: Vec3 = [0, 0, 0];

  for (const [code, dir, sign] of [
    ["KeyW", f, 1],
    ["KeyS", f, -1],
    ["KeyD", right, 1],
    ["KeyA", right, -1],
    ["KeyE", [0, 1, 0], 1],
    ["KeyQ", [0, 1, 0], -1],
  ] as const) {
    if (held.has(code)) {
      vec3.addScaled(wish, dir, sign, wish);
    }
  }

  if (wish.some((x) => x !== 0)) {
    flight = undefined;
    vec3.normalize(wish, wish);
    const speed = held.has("ShiftLeft") || held.has("ShiftRight") ? 9 : 3;
    vec3.lerp(velocity, vec3.scale(wish, speed), 1 - Math.exp(-dt * 10), velocity);
  } else {
    vec3.scale(velocity, Math.exp(-dt * 5), velocity);
  }

  vec3.addScaled(eye, velocity, dt, eye);
  eye[0] = Math.max(-9.7, Math.min(9.7, eye[0]));
  eye[1] = Math.max(0.25, Math.min(6.8, eye[1]));
  eye[2] = Math.max(-11.7, Math.min(11.7, eye[2]));
};

// ---------------------------------------------------------------- frame

const hud = required(document.querySelector<HTMLPreElement>("#hud"));
const hint = required(document.querySelector<HTMLDivElement>("#hint"));
const mag = required(document.querySelector<HTMLCanvasElement>("#mag"));
const magCtx = required(mag.getContext("2d"));
let depth = root
  .createTexture({ size: [1, 1] as [number, number], format: "depth24plus" })
  .$usage("render");
let fps = 60;
let totalMs = 0;
let last = performance.now();
let hudAt = 0;
const projection = mat4.create();
const viewMatrix = mat4.create();
const viewProjection = mat4.create();

/** set by __viewer.bands(): receives the next finished frame's pixels */
let capture: ((pixels: ImageData) => void) | undefined;

const afterFrame = () => {
  if (capture) {
    const copy = required(new OffscreenCanvas(canvas.width, canvas.height).getContext("2d"));
    copy.drawImage(canvas, 0, 0);
    capture(copy.getImageData(0, 0, canvas.width, canvas.height));
    capture = undefined;
  }

  mag.style.display = magnifier ? "block" : "none";

  if (magnifier) {
    magCtx.imageSmoothingEnabled = false;
    const w = mag.width / 4;
    const h = mag.height / 4;
    magCtx.drawImage(
      canvas,
      Math.round(canvas.width / 2 - w / 2),
      Math.round(canvas.height / 2 - h / 2),
      w,
      h,
      0,
      0,
      mag.width,
      mag.height,
    );
  }
};

const loop = create(root, (frame) => {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(dt, 1e-3) - fps) * 0.05;

  if (!paused) {
    animTime += dt;
  }

  moveCamera(dt);
  const target = screen.view(frame);
  const width = screen.width;
  const height = screen.height;

  if (depth.props.size[0] !== width || depth.props.size[1] !== height) {
    depth.destroy();
    depth = root.createTexture({ size: [width, height], format: "depth24plus" }).$usage("render");
  }

  mat4.perspective(FOV, width / height, NEAR, 80, projection);
  mat4.lookAt(eye, vec3.add(eye, forwardOf(yaw, pitch)), [0, 1, 0], viewMatrix);
  view.write(viewMatrix, projection);
  mat4.multiply(projection, viewMatrix, viewProjection);
  const viewport = [width, height] as const;

  // the nearest sheet under the pointer, then the node under it in that sheet's scene
  const css = clicked ?? (dragging ? undefined : mouse);
  const pointer = css
    ? ([(css[0] * width) / canvas.clientWidth, (css[1] * height) / canvas.clientHeight] as const)
    : ([width / 2, height / 2] as const);
  const under = sheets
    .values()
    .map((sheet, i) => ({ i, sheet, at: uvAt(sheet, viewProjection, viewport, pointer) }))
    .reduce<
      | { i: number; sheet: (typeof sheets)[number]; uv: readonly [number, number]; depth: number }
      | undefined
    >(
      (best, one) =>
        one.at && (!best || one.at.depth < best.depth) ? { ...one, ...one.at } : best,
      undefined,
    );
  const scene = under?.sheet.live?.scene;
  const t = scene && (scene.loop ? animTime % scene.duration : Math.min(animTime, scene.duration));
  const point = scene && ([under.uv[0] * scene.size[0], under.uv[1] * scene.size[1]] as const);

  // hitTest places every node, ~1 ms on the map: test again only when the scene or the point under the pointer moved
  if (
    scene &&
    point &&
    (lastHit?.scene !== scene ||
      Math.abs(point[0] - lastHit.point[0]) + Math.abs(point[1] - lastHit.point[1]) > 0.5)
  ) {
    lastHit = { scene, point, key: hitTest(scene, point, t)?.key };
  }

  hovered = under && { sheet: under.i, t: t ?? 0, key: scene && lastHit?.key };

  for (const [i, sheet] of sheets.entries()) {
    sheet.live?.hover(hovered?.sheet === i ? hovered.key : undefined);
  }

  if (clicked && hovered) {
    sheets[hovered.sheet]?.live?.click(hovered.key, hovered.t);
  }

  if (Math.abs(steps) >= 0.5 && hovered) {
    sheets[hovered.sheet]?.live?.wheel?.(Math.round(steps), hovered.t);
  }

  clicked = undefined;
  steps = Math.abs(steps) >= 0.5 ? 0 : steps;

  // a sheet whose state changed has a new scene: its textures redraw it on this update
  for (const sheet of sheets) {
    sheet.live?.settle();

    for (const texture of Object.values(sheet.textures)) {
      if (sheet.live && texture.scene !== sheet.live.scene) {
        texture.scene = sheet.live.scene;
      }
    }
  }

  globals.write({
    resolution: d.vec2f(width, height),
    hover: hovered ? (frames[hovered.sheet] ?? -1) : -1,
  });

  for (const panel of panels) {
    panel.textures[mode].update({
      viewProjection,
      viewport,
      t: animTime,
      quads: [{ model: panel.model, size: panel.size }],
    });
  }

  // tiles are still scenes: no t, so they redraw only when the camera needs another size
  for (const tile of tiles) {
    tile.textures[mode].update({ viewProjection, viewport, quads: tile.quads });
  }

  const active: Array<VectorTexture> = [...panels, ...tiles].map((one) => one.textures[mode]);
  totalMs =
    mode === "adaptive"
      ? budget(active, { ms: BUDGET_MS })
      : active.reduce((sum, texture) => sum + texture.cost, 0);

  const pass = frame.encoder.beginRenderPass({
    colorAttachments: { view: target, clearValue: [0.08, 0.08, 0.09, 1] },
    depthStencilAttachment: { view: depth },
  });
  solidPipeline.with(pass).draw(box.vertexCount, boxes.length);

  for (const [i, tile] of tiles.entries()) {
    const texture = tile.textures[mode];

    if (texture.stats.visible) {
      for (const group of tileGroups[i] ?? []) {
        tilePipeline.with(pass).with(group).with(texture.bindGroup).draw(6);
      }
    }
  }

  for (const [i, panel] of panels.entries()) {
    const texture = panel.textures[mode];
    const group = panelGroups[i];

    if (texture.stats.visible && group) {
      panelPipeline.with(pass).with(group).with(texture.bindGroup).draw(6);
    }
  }

  pass.end();
  frame.afterSubmit(afterFrame);

  const hovering = hovered && sheets[hovered.sheet];
  const hinted = hovering
    ? hovering.title + (hovering.live ? "  ·  " + hovering.live.hint : "")
    : "";

  if (hint.textContent !== hinted) {
    hint.textContent = hinted;
    hint.style.display = hinted ? "block" : "none";
  }

  if (now - hudAt > 200) {
    hudAt = now;
    const row = (label: string, name: string, texture: VectorTexture, extra: string) =>
      [
        label,
        name.slice(0, 18).padEnd(18),
        (texture.stats.visible ? "yes" : "no").padEnd(4),
        (texture.stats.visible
          ? texture.stats.size.join("x") +
            (mode === "adaptive" ? extra || " /" + texture.stats.capacity.join("x") : "")
          : "-"
        ).padEnd(20),
        (texture.stats.drawMs + texture.stats.uploadMs).toFixed(2).padStart(6),
        mode === "adaptive" ? " q" + texture.quality.toFixed(2) : "",
      ].join(" ");
    hud.textContent = [
      fps.toFixed(0) + " fps   " + mode + (paused ? "   paused" : ""),
      "draw+upload " +
        totalMs.toFixed(2) +
        " ms" +
        (totalMs > BUDGET_MS
          ? "  over budget (" + BUDGET_MS + " ms)"
          : "  budget " + BUDGET_MS + " ms"),
      "#  texture            vis  size                  ms",
      ...panels.map((panel, i) =>
        row(panel.rug ? "r" : String(i + 1), panel.title, panel.textures[mode], ""),
      ),
      ...tiles.map((tile) => {
        const texture = tile.textures[mode];
        return row("t", tile.name, texture, " @" + texture.stats.distance.toFixed(1) + "m");
      }),
    ].join("\n");
  }
});

animate(loop, { onError: reportError });

// ---------------------------------------------------------------- scripted checks (shots.ts)

Object.assign(globalThis, {
  __viewer: {
    sheets: () => sheets.map((s) => ({ name: s.name, title: s.title })),
    /** Where a point on sheet i (uv, 0 to 1 from its top-left) is on the page, in CSS pixels, for a scripted click. */
    screenOf: (i: number, [u, v]: [number, number]) => {
      const sheet = required(sheets[i]);
      const [x = 0, y = 0, z = 0] = vec3.transformMat4(
        [(u - 0.5) * sheet.size[0], (0.5 - v) * sheet.size[1], 0],
        sheet.model,
      );
      const [cx = 0, cy = 0, , cw = 1] = [0, 1, 2, 3].map(
        (k) =>
          (viewProjection[k] ?? 0) * x +
          (viewProjection[4 + k] ?? 0) * y +
          (viewProjection[8 + k] ?? 0) * z +
          (viewProjection[12 + k] ?? 0),
      );

      return [(cx / cw / 2 + 0.5) * canvas.clientWidth, (0.5 - cy / cw / 2) * canvas.clientHeight];
    },
    /** The sheet under the pointer and the node under it. */
    picked: () => hovered && { sheet: sheets[hovered.sheet]?.name, key: hovered.key },
    goto: (i: number, closeness = 1) => flyTo(poseFor(i, closeness), true),
    pose: (at: Vec3, y: number, p: number) => flyTo([at, y, p], true),
    overview: () => flyTo(OVERVIEW, true),
    setMode: (m: Mode) => {
      mode = m;
      modeSelect.value = m;
    },
    setPaused: (p: boolean) => {
      paused = p;
    },
    setTime: (t: number) => {
      animTime = t;
    },
    setMagnifier: (on: boolean) => {
      magnifier = on;
    },
    /**
     * Tile seam check: each tile's scene drawn at the size its texture holds, then the mean colour step across the wrap
     * (last column to first, last row to first) over the mean step between neighbouring columns or rows inside. Near 1
     * tiles cleanly; well above 1 shows a seam.
     */
    seams: () =>
      tiles.map((tile) => {
        const [w, h] = tile.textures[mode].stats.size;
        const ctx = required(new OffscreenCanvas(w, h).getContext("2d"));
        ctx.scale(w / tile.scene.size[0], h / tile.scene.size[1]);
        drawCanvas(ctx, drawList(tile.scene, tile.scene.still ?? 0));
        const { data } = ctx.getImageData(0, 0, w, h);
        const step = (a: number, b: number) =>
          [0, 1, 2].reduce((sum, c) => sum + Math.abs((data[a + c] ?? 0) - (data[b + c] ?? 0)), 0);
        let wrapU = 0;
        let insideU = 0;
        let wrapV = 0;
        let insideV = 0;

        for (let y = 0; y < h; y++) {
          wrapU += step((y * w + w - 1) * 4, y * w * 4);
          insideU += step((y * w + (w >> 1) - 1) * 4, (y * w + (w >> 1)) * 4);
        }

        for (let x = 0; x < w; x++) {
          wrapV += step(((h - 1) * w + x) * 4, x * 4);
          insideV += step((((h >> 1) - 1) * w + x) * 4, ((h >> 1) * w + x) * 4);
        }

        return {
          name: tile.name,
          size: [w, h],
          // null on an axis the tile doesn't wrap
          u: tile.repeat.includes("x") ? +(wrapU / Math.max(insideU, 1)).toFixed(2) : null,
          v: tile.repeat.includes("y") ? +(wrapV / Math.max(insideV, 1)).toFixed(2) : null,
        };
      }),
    /**
     * Regression check for paper-coloured bands: on a grid of points inside each visible panel, counts the points where
     * the scene itself is dark (a 128px reference raster) but the frame on screen is near-white.
     */
    bands: async () => {
      const { data, width, height } = await new Promise<ImageData>((resolve) => {
        capture = resolve;
      });

      return panels
        .values()
        .filter((panel) => panel.textures[mode].stats.visible)
        .map((panel) => {
          const { scene } = panel.textures[mode];
          const t = scene.loop && scene.duration > 0 ? animTime % scene.duration : animTime;
          const rw = 128;
          const rh = Math.round((128 * scene.size[1]) / scene.size[0]);
          const ref = required(new OffscreenCanvas(rw, rh).getContext("2d"));
          ref.scale(rw / scene.size[0], rh / scene.size[1]);
          drawCanvas(ref, drawList(scene, t));
          const reference = ref.getImageData(0, 0, rw, rh).data;
          let checked = 0;
          const flagged = new Set<number>();

          for (let gv = 0; gv < 32; gv++) {
            for (let gu = 0; gu < 32; gu++) {
              const u = 0.03 + (gu / 31) * 0.94;
              const v = 0.03 + (gv / 31) * 0.94;
              const r = (Math.floor(v * rh) * rw + Math.floor(u * rw)) * 4;
              // the sheet must be dark here and around here (3x3 reference texels), so white text can't count
              let refLight = 0;

              for (const o of [-rw - 1, -rw, -rw + 1, -1, 0, 1, rw - 1, rw, rw + 1]) {
                const q = r + o * 4;
                const a = (reference[q + 3] ?? 0) / 255;

                for (const [c, paper] of PAPER.entries()) {
                  refLight = Math.max(
                    refLight,
                    (reference[q + c] ?? 255) * a + paper * 255 * (1 - a),
                  );
                }
              }

              if (refLight > 90) {
                continue;
              }

              const [px = 0, py = 0, pz = 0] = vec3.transformMat4(
                [(u - 0.5) * panel.size[0], (0.5 - v) * panel.size[1], 0],
                panel.model,
              );
              const [cx = 0, cy = 0, , cw = 0] = [0, 1, 2, 3].map(
                (k) =>
                  (viewProjection[k] ?? 0) * px +
                  (viewProjection[4 + k] ?? 0) * py +
                  (viewProjection[8 + k] ?? 0) * pz +
                  (viewProjection[12 + k] ?? 0),
              );
              const x = cx / cw;
              const y = cy / cw;

              if (cw <= 0 || Math.abs(x) > 0.98 || Math.abs(y) > 0.98) {
                continue;
              }

              const p =
                (Math.floor((0.5 - y / 2) * height) * width + Math.floor((x / 2 + 0.5) * width)) *
                4;
              checked++;
              const rgb = [data[p] ?? 0, data[p + 1] ?? 0, data[p + 2] ?? 0];

              // paper: near-white and nearly grey (the panel shader multiplies paper by light and vignette)
              if (Math.min(...rgb) > 200 && Math.max(...rgb) - Math.min(...rgb) < 24) {
                flagged.add(gv * 32 + gu);
              }
            }
          }

          // a band is contiguous: count flagged points with at least two flagged grid neighbours, so a stray white
          // glyph pixel in the sheet doesn't count
          const bands = [...flagged].filter(
            (g) => [g - 1, g + 1, g - 32, g + 32].filter((n) => flagged.has(n)).length >= 2,
          );

          return {
            name: panel.name,
            checked,
            stray: flagged.size - bands.length,
            bands: bands.length,
            where: bands
              .slice(0, 4)
              .map((g) => [
                +(0.03 + ((g % 32) / 31) * 0.94).toFixed(2),
                +(0.03 + (Math.floor(g / 32) / 31) * 0.94).toFixed(2),
              ]),
          };
        })
        .toArray();
    },
    stats: () => ({
      eye: [...eye],
      canvas: [canvas.width, canvas.height],
      fps,
      totalMs,
      mode,
      tiles: tiles.map((tile) => ({
        name: tile.name,
        quality: tile.textures[mode].quality,
        ...tile.textures[mode].stats,
      })),
      panels: panels.map((panel) => ({
        name: panel.name,
        quality: panel.textures[mode].quality,
        ...panel.textures[mode].stats,
      })),
    }),
  },
});
