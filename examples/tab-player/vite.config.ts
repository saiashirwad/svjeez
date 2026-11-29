import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";
import { agentBridge } from "./agent-bridge.ts";

const stub = fileURLToPath(new URL("./node-stub.ts", import.meta.url));

export default defineConfig({
  plugins: [react(), agentBridge()],
  resolve: {
    conditions: ["@svjeez/source", ...defaultClientConditions],
    alias: [{ find: /^node:.*/, replacement: stub }],
  },
});
