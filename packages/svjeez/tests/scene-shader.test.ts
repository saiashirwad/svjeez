import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  center,
  clock,
  group,
  rect,
  ref,
  scene,
  sequence,
  shape,
  span,
  stack,
  tokens,
} from "svjeez";
import { shader } from "svjeez/fx";
import type { SceneElement } from "svjeez";
import type { ShaderInputs } from "svjeez/fx";
import { d } from "typegpu";
import { emitSvg, loadTypeGpu } from "svjeez/render";
import type { Model } from "svjeez/render";

expect(await loadTypeGpu(import.meta.dir)).toBe(true);

const { captured, everything, gradient, solid } = await import("./fixtures/shaders");

const made = (build: () => SceneElement): Model.Scene =>
  scene({ size: [300, 200], duration: 2, title: "Test" }, build);

/** The SVG on one line, without the indents. */
const flat = (out: string): string => out.replaceAll(/\n\s*/g, "");

const emitted = (build: () => SceneElement): string => flat(emitSvg(made(build)));

const storm = clock("storm", span(0.5, 1));

const fallback = shape({ geometry: rect(20, 20), fill: "#00ff00" });

/** What the page reads from the group's `data-shader-inputs`. */
const fieldsOf = (out: string): Omit<Model.ShaderMark, "wgsl"> => {
  const attribute = /data-shader-inputs="([^"]*)"/.exec(out)?.[1];

  const fields: Omit<Model.ShaderMark, "wgsl"> = JSON.parse(
    (attribute ?? "").replaceAll("&quot;", '"'),
  );
  return fields;
};

const sky = (inputs: ShaderInputs = {}) =>
  shader({ name: "sky", width: 80, height: 60, inputs, fragment: solid }, fallback);

const unfedAFunctionThatReadsAnInputItWasNot = () =>
  // @ts-expect-error The fragment reads inputs that this shader was not given.
  shader({ name: "sky", width: 80, height: 60, fragment: everything });

const capturingAFunctionThatReachesForAPlainFunctionOutside = () =>
  emitted(() => shader({ name: "sky", width: 80, height: 60, fragment: captured }));

describe("shader()", () => {
  test("is a slot that carries its WGSL in a script and its fallback after it", () => {
    const out = emitted(() =>
      shader(
        {
          name: "sky",
          width: 80,
          height: 60,
          at: [10, 20],
          anchor: "top-left",
          inputs: { storm },
          fragment: gradient,
        },
        fallback,
      ),
    );

    expect(out).toMatch(
      /<g data-slot="sky" data-slot-box="10 20 80 60" data-shader-inputs="[^"]*">/,
    );
    expect(out).toMatch(/<script type="text\/wgsl">.*<\/script><rect /);
  });

  test("writes WGSL that holds the user's code, a uniform struct and a full screen triangle", () => {
    const wgsl = /<script type="text\/wgsl">([\s\S]*?)<\/script>/.exec(
      emitSvg(
        made(() =>
          shader(
            { name: "sky", width: 80, height: 60, inputs: { storm }, fragment: gradient },
            fallback,
          ),
        ),
      ),
    )?.[1];

    expect(wgsl).toContain("fn shade(uv: vec2f, input: Inputs) -&gt; vec4f {");
    expect(wgsl).toContain("return vec4f(uv.x, uv.y, input.storm, 1f);");
    expect(wgsl).toContain("struct Inputs {\n  time: f32,\n  resolution: vec2f,\n  storm: f32,\n}");
    expect(wgsl).toContain("@group(0) @binding(0) var&lt;uniform&gt; svjeez_inputs: Inputs;");
    expect(wgsl).toContain("@vertex fn svjeez_vertex(");
    expect(wgsl).toContain("@fragment fn svjeez_fragment(");
    expect(wgsl).toContain("&amp; 2u");
  });

  test("lays the uniform struct out as time, resolution, then the inputs in the order given", () => {
    const body = shader({
      name: "sky",
      width: 80,
      height: 60,
      inputs: { storm, focus: [3, 4], tint: "#336699", gain: 2, off: [1, 2] },
      fragment: everything,
    });

    const { size, fields } = fieldsOf(emitted(() => body));

    expect(fields.map(({ name, kind, at }) => [name, kind, at])).toEqual([
      ["time", "time", 0],
      ["resolution", "resolution", 8],
      ["storm", "clock", 16],
      ["focus", "vec", 24],
      ["tint", "color", 32],
      ["gain", "number", 44],
      ["off", "vec", 48],
    ]);

    expect(size).toBe(64);
  });

  test("lays out as WGSL does, as TypeGPU measures its own struct", () => {
    const { size, fields } = fieldsOf(
      emitted(() =>
        shader({
          name: "sky",
          width: 80,
          height: 60,
          inputs: { gain: 2, tint: "#336699", storm, focus: [3, 4] },
          fragment: solid,
        }),
      ),
    );

    const struct = d.struct({
      time: d.f32,
      resolution: d.vec2f,
      gain: d.f32,
      tint: d.vec3f,
      storm: d.f32,
      focus: d.vec2f,
    });

    expect(size).toBe(d.sizeOf(struct));
    expect(fields.map((field) => field.at)).toEqual([0, 8, 16, 32, 44, 48]);
  });

  test("writes each input as what the page writes: a clock's name, a number, a point, colors in both schemes", () => {
    const palette = tokens({ light: { sea: "#ff0000" }, dark: { sea: "#0000ff" } });

    const { fields } = fieldsOf(
      emitted(() =>
        shader({
          name: "sky",
          width: 80,
          height: 60,
          inputs: {
            storm,
            weather: storm,
            gain: 0.5,
            off: [7, 9],
            tint: palette.sea,
            focus: "#00ff00",
          },
          fragment: solid,
        }),
      ),
    );

    const by = Object.fromEntries(fields.map((field) => [field.name, field]));

    expect(by.storm).toMatchObject({ kind: "clock", clock: "storm" });
    expect(by.weather).toMatchObject({ kind: "clock", name: "weather", clock: "storm" });
    expect(by.gain).toMatchObject({ kind: "number", value: 0.5 });
    expect(by.off).toMatchObject({ kind: "vec", value: [7, 9] });
    expect(by.tint).toMatchObject({ kind: "color", light: [1, 0, 0], dark: [0, 0, 1] });
    expect(by.focus).toMatchObject({ kind: "color", light: [0, 1, 0], dark: [0, 1, 0] });
  });

  test("a point input is where its anchor rests, in the slot's own pixels", () => {
    const target = ref();

    const out = emitted(() =>
      group([
        shape({
          ref: target,
          geometry: rect(40, 20),
          at: [100, 90],
          anchor: "top-left",
          fill: "#ff0000",
        }),
        shader({
          name: "sky",
          width: 80,
          height: 60,
          at: [30, 50],
          anchor: "top-left",
          inputs: { focus: target.center },
          fragment: solid,
        }),
      ]),
    );

    expect(fieldsOf(out).fields.find((field) => field.name === "focus")).toMatchObject({
      kind: "point",
      value: [90, 50],
    });
  });

  test("a point is found after layout, in a slot that a stack places", () => {
    const target = ref();

    const out = emitted(() =>
      group([
        shape({
          ref: target,
          geometry: rect(10, 10),
          at: [200, 150],
          anchor: "top-left",
          fill: "#ff0000",
        }),
        stack({ at: [20, 20], anchor: "top-left", gap: 10 }, [
          shape({ geometry: rect(30, 30), fill: "#0000ff" }),
          shader({
            name: "sky",
            width: 80,
            height: 60,
            inputs: { focus: target.topLeft },
            fragment: solid,
          }),
        ]),
      ]),
    );

    expect(fieldsOf(out).fields.find((field) => field.name === "focus")).toMatchObject({
      value: [180, 90],
    });
  });

  test("a function that reads an input it was not given fails by the node's name", () => {
    expect(() => emitted(unfedAFunctionThatReadsAnInputItWasNot)).toThrow(
      "shader(\"sky\")'s fragment function can't be turned into WGSL: Property 'focus' not found on 'input'",
    );
  });

  test("keeps its fallback and sits in a layout like a slot()", () => {
    const model = made(() =>
      stack({ key: "column", at: [10, 20], anchor: "top-left", gap: 5 }, [
        shape({ key: "bar", geometry: rect(30, 10), fill: "#ff0000" }),
        shader({ key: "fx", name: "fx", width: 80, height: 50, fragment: solid }, fallback),
      ]),
    );

    const [column] = model.root.children;
    const slotNode = column!.kind === "group" ? column!.children[1] : undefined;

    expect(slotNode?.slot).toBe("fx");
    expect(slotNode?.shader?.fields.map((field) => field.name)).toEqual(["time", "resolution"]);
    expect([slotNode?.box.width, slotNode?.box.height]).toEqual([80, 50]);
  });

  test("inputs are named apart from the two every shader has", () => {
    for (const name of ["time", "resolution"]) {
      expect(() => emitted(() => sky({ [name]: 1 }))).toThrow(
        `shader("sky") has an input named "${name}", which every shader already has.`,
      );
    }

    for (const name of ["1st", "a b", "", "_x"]) {
      expect(() => emitted(() => sky({ [name]: 1 }))).toThrow(
        "but a name is letters, digits and _",
      );
    }
  });

  test("an input is a clock, an anchor, a color, a number or a point, and nothing else", () => {
    expect(() => emitted(() => sky({ gain: Number.NaN }))).toThrow(
      'shader("sky") input "gain" is NaN, but a number must be finite.',
    );

    // SAFETY: a scene in plain JavaScript can hand over anything.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
    for (const wrong of ["red", [1, 2, 3], { x: 1 }, null] as Array<never>) {
      expect(() => emitted(() => sky({ gain: wrong }))).toThrow('input "gain" is');
    }

    expect(() => emitted(() => sky({ gain: "#12" }))).toThrow(
      "needs #rgb or #rrggbb colors, got #12.",
    );
  });

  test("needs a name, a size and a fragment function", () => {
    expect(() =>
      emitted(() => shader({ name: "1st", width: 10, height: 10, fragment: solid })),
    ).toThrow("shader() needs a name of letters, digits, - and _ that starts with a letter");

    expect(() =>
      emitted(() => shader({ name: "sky", width: 0, height: 10, fragment: solid })),
    ).toThrow("needs a width and a height above 0, got 0 by 10.");

    // SAFETY: a scene in plain JavaScript can hand over anything.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
    const none = undefined as never;

    expect(() =>
      emitted(() => shader({ name: "sky", width: 10, height: 10, fragment: none })),
    ).toThrow('shader("sky") needs a fragment function, got undefined.');
  });

  test("a function that reaches for a plain function outside fails by the node's name and place", () => {
    expect(capturingAFunctionThatReachesForAPlainFunctionOutside).toThrow(
      "shader(\"sky\")'s fragment function can't be turned into WGSL:",
    );
    expect(capturingAFunctionThatReachesForAPlainFunctionOutside).toThrow(
      "Function 'helper' is not marked with the 'use gpu' directive",
    );
  });

  test("a function the transform did not compile says to use the CLI or @svjeez/vite", () => {
    // SAFETY: the source is a "use gpu" function from `d.v2f` to `d.v4f`.
    // oxlint-disable-next-line typescript/no-unsafe-call -- Deliberately create an untransformed shader to exercise the runtime's compiler error.
    const plain: (uv: d.v2f) => d.v4f = new Function(
      "d",
      "return (uv) => { 'use gpu'; return d.vec4f(uv, 0, 1); };",
    )(d);

    expect(() =>
      emitted(() => shader({ name: "sky", width: 10, height: 10, fragment: plain })),
    ).toThrow("Missing metadata for tgpu.fn function body");
    expect(() =>
      emitted(() => shader({ name: "sky", width: 10, height: 10, fragment: plain })),
    ).toThrow("build it with the svjeez CLI or @svjeez/vite");
  });

  test("on a runtime that can't compile, it says why instead of TypeGPU's error", () => {
    // SAFETY: the source is a "use gpu" function from `d.v2f` to `d.v4f`.
    // oxlint-disable-next-line typescript/no-unsafe-call -- Deliberately create an untransformed shader to exercise the runtime's compiler error.
    const plain: (uv: d.v2f) => d.v4f = new Function(
      "d",
      "return (uv) => { 'use gpu'; return d.vec4f(uv, 0, 1); };",
    )(d);

    const why = Symbol.for("svjeez.typegpu.uncompiled");

    Reflect.set(globalThis, why, {
      why: 'Node v22.12.0 can\'t compile "use gpu" functions.',
      fix: "Run the scene on Node 22.15 or later, or under Bun.",
    });

    try {
      expect(() =>
        emitted(() => shader({ name: "sky", width: 10, height: 10, fragment: plain })),
      ).toThrow(
        `shader("sky")'s fragment function can't be turned into WGSL. Node v22.12.0 can't compile "use gpu" functions. Run the scene on Node 22.15 or later, or under Bun.`,
      );
    } finally {
      Reflect.deleteProperty(globalThis, why);
    }
  });

  test("without TypeGPU loaded, it says what to install", async () => {
    Reflect.deleteProperty(globalThis, Symbol.for("svjeez.typegpu"));

    try {
      expect(() => emitted(() => sky())).toThrow(
        'shader("sky") needs TypeGPU, which this scene was not loaded with. Install typegpu and unplugin-typegpu',
      );
    } finally {
      await loadTypeGpu(import.meta.dir);
    }
  });

  test("two shaders in one scene each have a name of their own", () => {
    expect(() =>
      emitted(() =>
        center([
          shader({ name: "sky", width: 10, height: 10, fragment: solid }),
          shader({ name: "sky", width: 10, height: 10, fragment: solid }),
        ]),
      ),
    ).toThrow('Two slot()s are both named "sky".');
  });

  test("a shader moves on a clock like any slot, and is written once", () => {
    const out = emitted(() =>
      sequence({ clock: storm }, [
        shader({ name: "sky", width: 10, height: 10, fragment: solid, inputs: { storm } }),
      ]),
    );

    expect(out.match(/<script type="text\/wgsl">/g)?.length).toBe(1);
  });
});

describe("loadTypeGpu", () => {
  test("finds nothing, and changes nothing, in a project without typegpu", async () => {
    expect(await loadTypeGpu(mkdtempSync(join(tmpdir(), "svjeez-no-gpu-")))).toBe(false);
  });
});
