import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { BunServices } from "@effect/platform-bun";
import { Effect, Layer, ManagedRuntime } from "effect";
import { BunImport } from "../src/loader.ts";
import { Workspace } from "../src/workspace.ts";

const dir = new URL("./.project-" + process.pid + "/", import.meta.url).pathname.replace(/\/$/, "");

const scene = (radius: number) => `import { circle, scene, shape } from "svjeez";

const RADIUS = ${radius};

export default scene({ size: [100, 100], title: "Dot", desc: "A dot." }, () =>
  shape({ geometry: circle(RADIUS), fill: "#888888", offset: [50, 50] }),
);
`;

const live = ManagedRuntime.make(
  Workspace.layer({ root: dir, mode: "project" }).pipe(
    Layer.provide(BunImport(dir)),
    Layer.provide(BunServices.layer),
  ),
);

const run = <A, E>(effect: Effect.Effect<A, E, Workspace>) => live.runPromise(effect);

beforeAll(async () => {
  await Bun.write(dir + "/a.ts", scene(10));
  await Bun.write(dir + "/b.ts", scene(20));
});

afterAll(async () => {
  await live.dispose();
  await Bun.$`rm -rf ${dir}`.quiet();
});

describe("a project", () => {
  test("lists its scenes and opens none until asked", async () => {
    const view = await run(Effect.flatMap(Workspace, (w) => w.state));

    expect(view.scenes).toEqual(["a.ts", "b.ts"]);
    expect(view.file).toBeUndefined();
  });

  test("switching scenes and back keeps a scene's history to undo", async () => {
    await run(Effect.flatMap(Workspace, (w) => w.open("a.ts")));
    const kept = await run(Effect.flatMap(Workspace, (w) => w.commit("RADIUS", 12)));

    expect(kept.log).toEqual({ labels: ["RADIUS: 10 → 12"], at: 1 });

    const other = await run(Effect.flatMap(Workspace, (w) => w.open("b.ts")));

    expect(other).toMatchObject({ file: "b.ts", log: { labels: [], at: 0 } });

    const back = await run(Effect.flatMap(Workspace, (w) => w.open("a.ts")));

    expect(back.log).toEqual({ labels: ["RADIUS: 10 → 12"], at: 1 });
    await run(Effect.flatMap(Workspace, (w) => w.undo));
    expect(await Bun.file(dir + "/a.ts").text()).toBe(scene(10));
  });

  test("a file that is not one of its scenes is refused", async () => {
    expect(run(Effect.flatMap(Workspace, (w) => w.open("../elsewhere.ts")))).rejects.toThrow();
  });
});
