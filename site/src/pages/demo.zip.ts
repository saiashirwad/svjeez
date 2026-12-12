import type { APIContext } from "astro";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Ship the matching plugins with the scenes while npm still has the older API.
export const GET = ({ site }: APIContext) => {
  const cwd = mkdtempSync(join(tmpdir(), "svjeez-demo-"));
  try {
    for (const name of ["diagrams", "mermaid", "fonts"]) {
      const dir = resolve("../packages", name);
      execFileSync("bun", ["run", "build:package"], { cwd: dir });
      cpSync(join(dir, "package-dist"), join(cwd, "plugins", name), { recursive: true });
    }
    for (const file of [
      "colors.ts",
      "blip.ts",
      "required.ts",
      "meadow.ts",
      "cache/index.ts",
      "eviction/index.ts",
      "waterfall/index.ts",
      "checkout/index.ts",
      "pollinate/index.ts",
      "lilypads/index.ts",
      "rainfall/index.ts",
    ]) {
      cpSync(resolve("../examples", file), join(cwd, "examples", file));
    }
    cpSync(resolve("src/scenes/film/index.ts"), join(cwd, "site/src/scenes/film/index.ts"));
    writeFileSync(
      join(cwd, "package.json"),
      JSON.stringify(
        {
          name: "second-request",
          private: true,
          type: "module",
          workspaces: ["plugins/*"],
          dependencies: { svjeez: new URL("/svjeez.tgz", site).href, tsx: "^4.20.0" },
          scripts: {
            reel: "svjeez svg site/src/scenes/film/index.ts --out reel.svg",
            pollinate: "svjeez svg examples/pollinate/index.ts --out pollinate.svg",
            lilypads: "svjeez svg examples/lilypads/index.ts --out lilypads.svg",
            rainfall: "svjeez svg examples/rainfall/index.ts --out rainfall.svg",
            checkout: "svjeez svg examples/checkout/index.ts --out checkout.svg",
          },
        },
        null,
        2,
      ),
    );
    writeFileSync(
      join(cwd, "README.md"),
      `# The second request

Use Node 22+ and run these commands in the extracted directory.

    npm install
    npm run reel
    npm run checkout

Open reel.svg and checkout.svg in your browser. The first render downloads the fonts.

Change the paths and timing in examples/checkout/index.ts to follow a different order.
A path lists connected Mermaid node IDs. A single ID holds focus on one node.
Each span gives a start time and duration in seconds. Keep the cues in order without overlaps.
The reel composes examples/cache, examples/eviction and examples/waterfall on one timeline.
The request timings are illustrative.

Run npm run pollinate, npm run lilypads or npm run rainfall for the garden scenes.
Try changing the target flower, removing a bridge or editing the weekly rainfall.
`,
    );
    execFileSync(
      "zip",
      ["-qr", "demo.zip", "plugins", "examples", "site", "package.json", "README.md"],
      { cwd },
    );
    return new Response(new Uint8Array(readFileSync(join(cwd, "demo.zip"))), {
      headers: { "Content-Type": "application/zip" },
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
};
