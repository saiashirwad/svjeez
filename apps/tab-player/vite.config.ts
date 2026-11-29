import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";
import { agentBridge } from "./server/agent-bridge.ts";

const stub = fileURLToPath(new URL("./server/node-stub.ts", import.meta.url));

export default defineConfig({
  plugins: [agentBridge()],
  resolve: {
    conditions: ["@svjeez/source", ...defaultClientConditions],
    alias: [{ find: /^node:.*/, replacement: stub }],
  },
});
