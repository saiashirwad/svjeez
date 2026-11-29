import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";

const stub = fileURLToPath(new URL("./node-stub.ts", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    conditions: ["@svjeez/source", ...defaultClientConditions],
    alias: [{ find: /^node:.*/, replacement: stub }],
  },
});
