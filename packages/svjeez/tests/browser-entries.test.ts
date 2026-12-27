import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const src = join(import.meta.dir, "../src");
const transpiler = new Bun.Transpiler({ loader: "ts" });

/** Every module `file` loads as soon as it is imported, with the chain of files that leads to it. */
const loaded = (file: string, chain: ReadonlyArray<string>, seen: Map<string, string>) => {
  for (const { path, kind } of transpiler.scanImports(readFileSync(file, "utf8"))) {
    if (kind !== "import-statement") {
      continue;
    }
    const local = path.startsWith(".")
      ? [join(dirname(file), path), join(dirname(file), `${path}.ts`)].find(
          (each) => each.endsWith(".ts") && existsSync(each),
        )
      : undefined;
    const name = local ?? path;

    if (seen.has(name)) {
      continue;
    }
    const here = [...chain, local ? relative(src, local) : path];
    seen.set(name, here.join(" > "));

    if (local) {
      loaded(local, here, seen);
    }
  }

  return seen;
};

test.each(["index", "draw", "fx", "params", "render", "page"])(
  "svjeez/%s loads in a browser: nothing it imports up front needs Node",
  (entry) => {
    const modules = loaded(join(src, `${entry}.ts`), [entry], new Map());

    expect(
      [...modules].flatMap(([name, chain]) => (name.startsWith("node:") ? [chain] : [])),
    ).toEqual([]);
  },
);
