import manifest from "../../../packages/svjeez/package.json";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const GET = () => {
  const core = resolve("../packages/svjeez");
  const cwd = mkdtempSync(join(tmpdir(), "svjeez-site-"));
  try {
    execFileSync("bun", ["run", "build:package"], { cwd: core });
    writeFileSync(
      join(cwd, "package.json"),
      JSON.stringify({
        ...manifest,
        scripts: undefined,
        devDependencies: undefined,
        version: manifest.version + ".site",
      }),
    );
    for (const file of ["LICENSE", "README.md", ...manifest.files]) {
      cpSync(join(core, file), join(cwd, file), { recursive: true });
    }
    // Bun inlines the build machine's absolute path in the Node HTTP adapter.
    const dist = join(cwd, "package-dist");
    for (const name of readdirSync(dist).filter((name) => name.endsWith(".js"))) {
      const file = join(dist, name);
      const source = readFileSync(file, "utf8");
      const portable = source.replaceAll(
        /var __filename = "[^"]+";/g,
        "var __filename = undefined;",
      );
      if (source !== portable) {
        writeFileSync(file, portable);
      }
    }
    execFileSync("bun", ["pm", "pack", "--ignore-scripts", "--filename", "svjeez.tgz"], { cwd });
    return new Response(new Uint8Array(readFileSync(join(cwd, "svjeez.tgz"))), {
      headers: { "Content-Type": "application/gzip" },
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
};
