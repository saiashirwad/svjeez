import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";
import type { Plugin } from "vite";
import { agentBridge } from "./server/agent-bridge.ts";

const stub = fileURLToPath(new URL("./server/node-stub.ts", import.meta.url));

/** Writes `sw.js` (from `sw.js` here) into the build, with the names of every built file to keep for offline starts. */
const serviceWorker = (): Plugin => ({
  name: "tab-player:service-worker",
  apply: "build",
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((name) => !name.endsWith(".map"));
    const build = createHash("sha256").update(files.join()).digest("hex").slice(0, 12);

    this.emitFile({
      type: "asset",
      fileName: "sw.js",
      source: readFileSync(new URL("./sw.js", import.meta.url), "utf8")
        .replace("__BUILD__", build)
        .replace("__PRECACHE__", ["/", "/index.html", ...files.map((name) => `/${name}`)].join()),
    });
  },
});

export default defineConfig({
  plugins: [agentBridge(), serviceWorker()],
  resolve: {
    conditions: ["@svjeez/source", ...defaultClientConditions],
    alias: [{ find: /^node:.*/, replacement: stub }],
  },
});
