import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { BunServices } from "@effect/platform-bun";
import { Effect, Layer, ManagedRuntime } from "effect";
import { BunImport } from "../src/loader.ts";
import { Workspace } from "../src/workspace.ts";

const dir = new URL("./.svg-" + process.pid + "/", import.meta.url).pathname;
const file = dir + "plain.ts";

const live = ManagedRuntime.make(
  Workspace.layer({ root: dir, mode: "file", file }).pipe(
    Layer.provide(BunImport(dir)),
    Layer.provide(BunServices.layer),
  ),
);

beforeAll(async () => {
  await Bun.write(
    file,
    'export default () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>`;\n',
  );
});

afterAll(async () => {
  await live.dispose();
  await Bun.$`rm -rf ${dir}`.quiet();
});

describe("a scene that exports an SVG string", () => {
  test("opens and shows its svg", async () => {
    const view = await live.runPromise(Effect.flatMap(Workspace, (w) => w.state));

    expect(view.error).toBeUndefined();
    expect(view.svg).toContain("<rect");
  });
});
