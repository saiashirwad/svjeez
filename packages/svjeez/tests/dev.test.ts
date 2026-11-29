import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("a rejected dev check replies with an error, clears its task and can retry", () => {
  const dir = mkdtempSync(join(tmpdir(), "svjeez-dev-"));
  const file = join(dir, "scene.ts");
  writeFileSync(file, "");
  const command = `console.log(JSON.stringify(process.argv.includes("check")
    ? { problems: [] }
    : { svg: "<svg/>", warnings: [], lanes: [] }));`;
  const script = `
    import { NodeServices } from "@effect/platform-node";
    import { Effect, Scope } from "effect";
    import { dev } from ${JSON.stringify(join(import.meta.dir, "../src/dev.ts"))};
    const unhandled = [];
    process.on("unhandledRejection", (error) => unhandled.push(String(error)));
    const command = [process.execPath, "-e", ${JSON.stringify(command)}];
    const url = await Effect.runPromise(
      dev({ file: ${JSON.stringify(file)}, command, port: 0 }).pipe(
        Scope.provide(Scope.makeUnsafe()),
        Effect.provide(NodeServices.layer),
      ),
    );
    const check = async () => (await fetch(url + "/check?version=1", {
      signal: AbortSignal.timeout(2000)
    })).json();
    command[0] = "\\0";
    const failed = await check();
    command[0] = process.execPath;
    const retried = await check();
    await new Promise((done) => setTimeout(done, 0));
    console.log(JSON.stringify({ failed, retried, unhandled }));
    process.exit(0);
  `;

  try {
    const result = Bun.spawnSync([process.execPath, "--eval", script], { timeout: 10_000 });
    expect(result.exitCode).toBe(0);
    const output: {
      failed: { error: string };
      retried: { problems: Array<unknown> };
      unhandled: Array<string>;
    } = JSON.parse(result.stdout.toString().trim().split("\n").at(-1)!);
    expect(output.failed.error).toContain("NUL character");
    expect(output.retried).toEqual({ problems: [] });
    expect(output.unhandled).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
