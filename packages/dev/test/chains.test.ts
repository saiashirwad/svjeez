import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { BunServices } from "@effect/platform-bun";
import { Effect, Layer, ManagedRuntime } from "effect";
import { BunImport } from "../src/loader.ts";
import { Workspace } from "../src/workspace.ts";

const dir = new URL("./.chains-" + process.pid + "/", import.meta.url).pathname;
const file = dir + "spin.ts";

const text = `import { shape, circle, ease, scene, span, track } from "svjeez";

const spin = track(0).to(360, span(0.5, 1), { curve: ease.out }).rewind(0.5, { curve: ease.out });
const other = track(0).to(90, span(0.5, 1), { curve: ease.in });

export default scene({ size: [100, 100], duration: 4, title: "Spin", desc: "A dot turns." }, () =>
  shape({ geometry: circle(10), fill: "#888888", offset: [50, 50], rotate: spin, opacity: other.map((t) => t / 90) })
);
`;

const twins = dir + "twins.ts";

const TWINS = `import { shape, circle, scene, span, track } from "svjeez";

const intro = span(0, 1);
const fade = track(0).to(1, intro);
const grow = track(1).to(2, span(0, 1));

export default scene({ size: [100, 100], duration: 2, title: "Twins", desc: "Two equal spans." }, () =>
  shape({ geometry: circle(10), fill: "#888888", offset: [50, 50], opacity: fade, scale: grow })
);
`;

const live = ManagedRuntime.make(
  Workspace.layer({ root: dir, mode: "file", file }).pipe(
    Layer.provide(BunImport(dir)),
    Layer.provide(BunServices.layer),
  ),
);

const state = () => live.runPromise(Effect.flatMap(Workspace, (w) => w.state));

beforeAll(async () => {
  await Bun.write(file, text);
  await Bun.write(twins, TWINS);
});

afterAll(async () => {
  await live.dispose();
  await Bun.$`rm -rf ${dir}`.quiet();
});

describe("motion chains in the workspace", () => {
  test("each step's target and curve are signals of their own, written at their sites", async () => {
    const view = await state();
    const target = view.controls.find((c) => c.key === "spin.step0.target");
    const curve = view.controls.find((c) => c.key === "spin.step0.ease");

    expect(target).toMatchObject({ kind: "number", value: 360 });
    expect(curve).toMatchObject({ kind: "ease", value: "ease.out" });
    expect(target?.sites[0]?.text).toBe("360");
    expect(view.marks.some((mark) => mark.key === "spin.step0.target")).toBe(true);
  });

  test("a lane's moves are tied to their chain's steps, not to another chain's equal span", async () => {
    const view = await state();

    const moves = (prop: string) => view.lanes.find((lane) => lane.lane === prop)?.spans;

    expect(moves("rotate")?.map((span) => span.signal)).toEqual(["spin.step0", "spin.step1"]);
    expect(moves("opacity")?.map((span) => span.signal)).toEqual(["other.step0"]);
  });

  test("two equal spans a few lines apart each name the signal written in their own call", async () => {
    const runtime = ManagedRuntime.make(
      Workspace.layer({ root: dir, mode: "file", file: twins }).pipe(
        Layer.provide(BunImport(dir)),
        Layer.provide(BunServices.layer),
      ),
    );

    try {
      const view = await runtime.runPromise(Effect.flatMap(Workspace, (w) => w.state));
      const moves = (prop: string) => view.lanes.find((lane) => lane.lane === prop)?.spans;

      expect(moves("opacity")?.map((span) => span.signal)).toEqual(["intro"]);
      expect(moves("scale")?.map((span) => span.signal)).toEqual(["grow.step0"]);
    } finally {
      await runtime.dispose();
    }
  });
});
