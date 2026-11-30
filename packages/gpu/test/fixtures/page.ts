// Browser side of texture.test.ts: shows a dark scene on a quad through vectorTexture and a "use gpu" fragment shader,
// from each camera depth asked for, and counts the paper-white pixels where the scene is dark.
import { vectorTexture } from "@svjeez/gpu";
import { circle, rect, scene, shape } from "svjeez";
import { d, std, tgpu } from "typegpu";

const WIDTH = 480;
const HEIGHT = 320;
/** World size of the quad: the scene's 800 x 600 at 1/400. */
const SIZE = [2, 1.5] as const;

const dark = scene({ size: [800, 600], duration: 1, title: "Dark" }, (canvas) => [
  shape({ geometry: canvas.rect, fill: "#1d3557" }),
  ...Array.from({ length: 12 }, (_, i) =>
    shape({ geometry: circle(20), offset: [60 + i * 62, 300], fill: "#e76f51" }),
  ),
  shape({ geometry: rect(700, 8), offset: [50, 100], fill: "#a8dadc" }),
]);

const light = scene({ size: [800, 600], duration: 1, title: "Light" }, (canvas) => [
  shape({ geometry: canvas.rect, fill: "#ffffff" }),
]);

const root = await tgpu.init();
const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
const context = root.configureContext({ canvas, alphaMode: "premultiplied", format: "rgba8unorm" });
const texture = await vectorTexture(root, dark, { kind: "panel" });
const Draw = d.struct({ mvp: d.mat4x4f });
const draw = root.createUniform(Draw);
const pipeline = root.createRenderPipeline({
  vertex: ({ $vertexIndex }) => {
    "use gpu";
    // two triangles: corners (0, 0), (0, 1), (1, 1) and (0, 0), (1, 1), (1, 0)
    const i = $vertexIndex;
    const uv = d.vec2f(
      std.select(0, 1, i === 2 || i === 4 || i === 5),
      std.select(0, 1, i === 1 || i === 2 || i === 4),
    );
    const local = d.vec4f((uv.x - 0.5) * SIZE[0], (0.5 - uv.y) * SIZE[1], 0, 1);

    return { $position: std.mul(draw.$.mvp, local), uv };
  },
  fragment: ({ uv }) => {
    "use gpu";
    const color = texture.sample(uv);

    return d.vec4f(std.add(color.xyz, d.vec3f(1 - color.w)), 1);
  },
  targets: { format: "rgba8unorm" },
});
const reader = new OffscreenCanvas(WIDTH, HEIGHT).getContext("2d", { willReadFrequently: true });

/** Camera at (x, 0, z) looking down -z, 60 degrees high; the quad stands at the origin. */
const show = (x: number, z: number) => {
  const f = 1 / Math.tan(Math.PI / 6);
  const near = 0.01;
  const far = 100;
  // projection * view, column-major
  const vp = [
    f / (WIDTH / HEIGHT),
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    far / (near - far),
    -1,
    (-x * f) / (WIDTH / HEIGHT),
    0,
    (-z * far) / (near - far) + (near * far) / (near - far),
    z,
  ] as const;
  const stats = texture.update({
    viewProjection: vp,
    viewport: [WIDTH, HEIGHT],
    quads: [{ model: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], size: SIZE }],
  });

  draw.write({ mvp: d.mat4x4f(...vp) });
  pipeline
    .with(texture.bindGroup)
    .withColorAttachment({ view: context, clearValue: [0, 0, 0, 1] })
    .draw(6);

  if (!reader) {
    throw new Error("No 2D context.");
  }
  reader.drawImage(canvas, 0, 0);
  const { data } = reader.getImageData(0, 0, WIDTH, HEIGHT);
  let paper = 0;

  for (let p = 0; p < data.length; p += 4) {
    paper += Math.min(data[p] ?? 0, data[p + 1] ?? 0, data[p + 2] ?? 0) > 235 ? 1 : 0;
  }

  return { size: stats.size, capacity: stats.capacity, visible: stats.visible, paper };
};

declare global {
  /** Set by this page once it loads: each pose's texture size and paper-white pixel count. */
  var shown: (
    poses: ReadonlyArray<readonly [x: number, z: number]>,
  ) => Array<ReturnType<typeof show>>;
  /** Shows the white scene in place of the dark one. */
  var lighten: () => void;
}

globalThis.shown = (poses) => poses.map(([x, z]) => show(x, z));
globalThis.lighten = () => {
  texture.scene = light;
};
