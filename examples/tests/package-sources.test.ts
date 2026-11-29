import { expect, test } from "bun:test";
import { Glob } from "bun";
import { join } from "node:path";

const packages = join(import.meta.dir, "../../packages");

const files = [...new Glob("*/{src,test,tests}/**/*.{ts,tsx}").scanSync(packages)].filter(
  (file) => !file.startsWith("svjeez/"),
);

test("package sources and tests build nodes with factories, never svjeez JSX or removed subpaths", async () => {
  const offenders: Array<string> = [];

  const removed =
    /@jsxImportSource\s+svjeez\b|from\s+["']svjeez\/(jsx-runtime|jsx-dev-runtime|tools|typecheck)["']/;

  for (const file of files) {
    const text = await Bun.file(join(packages, file)).text();

    if (removed.test(text)) {
      offenders.push(file);
    }
  }

  expect(offenders).toEqual([]);
});
