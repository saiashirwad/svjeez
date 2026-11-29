// Vite expands import.meta.glob at build time; under bun test, this does the same for the registry's plug-in folders.
import { plugin } from "bun";
import { dirname, join } from "node:path";

const GLOB = /import\.meta\.glob<[\s\S]*?>\(\s*"([^"]+)",\s*\{\s*eager: true,?\s*\}\s*,?\s*\)/g;

await plugin({
  name: "import-meta-glob",
  setup(build) {
    build.onLoad({ filter: /registry\.ts$/ }, async ({ path }) => {
      const source = await Bun.file(path).text();
      const imports: Array<string> = [];
      let n = 0;
      const contents = source.replaceAll(GLOB, (_, pattern: string) => {
        const entries = [...new Bun.Glob(pattern).scanSync(dirname(path))].map((file) => {
          const name = `__glob${n++}`;
          imports.push(`import * as ${name} from ${JSON.stringify(join(dirname(path), file))};`);

          return `${JSON.stringify(file)}: ${name}`;
        });

        return `{ ${entries.join(", ")} }`;
      });

      return { contents: `${imports.join("\n")}\n${contents}`, loader: "ts" };
    });
  },
});
