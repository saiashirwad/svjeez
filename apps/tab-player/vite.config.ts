import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";

const stub = fileURLToPath(new URL("./server/node-stub.ts", import.meta.url));
const server = `localhost:${process.env["TAB_PORT"] ?? 5300}`;

export default defineConfig({
  resolve: {
    conditions: ["@svjeez/source", ...defaultClientConditions],
    alias: [{ find: /^node:.*/, replacement: stub }],
  },
  // The page talks to the one server (server/main.ts): the library, its socket and agents' MCP.
  server: {
    proxy: {
      "/api": `http://${server}`,
      "/mcp": `http://${server}`,
      "/ws": { target: `ws://${server}`, ws: true },
    },
  },
});
