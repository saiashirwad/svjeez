import svelte from "@astrojs/svelte";
import svjeez from "@svjeez/astro";
import { defineConfig, fontProviders } from "astro/config";
import { writeFile } from "node:fs/promises";
import { defaultClientConditions, defaultServerConditions } from "vite";
import type { Plugin } from "vite";

const source = "@svjeez/source";
const workspace = ["svjeez", "@svjeez/vite", "@svjeez/astro"];

// Match only retired pages so new examples and genuine 404s still reach Astro.
const retiredExamples = [
  "cache",
  "checkout",
  "clips",
  "count",
  "derived",
  "epicycles",
  "escapement",
  "eviction",
  "geometry",
  "icons",
  "layout",
  "lilypads",
  "morph",
  "paint",
  "pollinate",
  "rainfall",
  "skywhale",
  "snailmail",
  "springs",
  "starfishing",
  "type",
  "waterfall",
];
const redirects = {
  "/why": "/",
  "/story": "/intro",
  "/dom": "/#film",
  ...Object.fromEntries(retiredExamples.map((name) => [`/examples/${name}`, "/examples/"])),
};

const workspaceSources: Plugin = {
  name: "workspace-sources",
  configEnvironment: (_, config) =>
    config.consumer === "client"
      ? {
          resolve: {
            conditions: [source, ...(config.resolve?.conditions ?? defaultClientConditions)],
          },
        }
      : {
          resolve: {
            conditions: [source, ...(config.resolve?.conditions ?? defaultServerConditions)],
            noExternal: workspace,
          },
        },
};

export default defineConfig({
  site: "https://svjeez.texoport.in",
  build: { format: "preserve" },
  redirects,
  integrations: [
    svjeez(),
    svelte(),
    {
      name: "cloudflare-redirects",
      hooks: {
        // Astro emits HTML fallbacks. Cloudflare can redirect before serving a page.
        "astro:build:done": async ({ dir }) => {
          const rules = Object.entries(redirects).flatMap(([from, to]) => [
            `${from} ${to} 301`,
            `${from}/ ${to} 301`,
          ]);
          await writeFile(new URL("_redirects", dir), rules.join("\n") + "\n");
        },
      },
    },
  ],
  prefetch: { defaultStrategy: "hover" },
  // Safari stops every SVG <img> animation on a page that shows Astro's dev toolbar, so dev would lie about the site.
  devToolbar: { enabled: false },
  fonts: [
    {
      provider: fontProviders.google(),
      name: "JetBrains Mono",
      cssVariable: "--font-mono",
      weights: [400, 500, 600],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["ui-monospace", "monospace"],
    },
  ],
  vite: {
    plugins: [workspaceSources],
    server: {
      fs: { allow: [".."] },
      // The type checker writes a temporary tsconfig here. Reloading during a render can break the scene.
      watch: { ignored: ["**/.svelte-check/**"] },
    },
  },
});
