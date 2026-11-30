/**
 * Serves the gallery: index.html and page.ts, bundled with unplugin-typegpu for its "use gpu" shaders and rebuilt on each
 * load, so edits show on reload. Run: bun examples/gpu-gallery/serve.ts (PORT to pick the port).
 */
import type { BunPlugin } from "bun";
import typegpu from "unplugin-typegpu/bun";

const here = import.meta.dir;

/**
 * The scenes import their fonts from ../fonts/faces.ts, which loads them through @svjeez/fonts' disk cache: Node only. The
 * page gets a stand-in that builds the same fonts from the bytes Bun loaded here.
 */
const faces: BunPlugin = {
  name: "gallery-faces",
  setup: (build) => {
    build.onLoad({ filter: /\/examples\/fonts\/faces\.ts$/ }, async () => {
      const loaded = await import("../fonts/faces.ts");
      const face = (one: (typeof loaded)["mono"]) =>
        `font(bytes(${JSON.stringify(one.href)}), ${JSON.stringify({
          family: one.family,
          weight: one.weight,
          italic: one.italic,
          fallback: one.fallback,
          ligatures: one.ligatures,
          features: one.features,
          subset: one.subset,
        })})`;
      const contents = [
        `import { font } from "svjeez";`,
        `const bytes = (href) => Uint8Array.from(atob(href.slice(href.indexOf(",") + 1)), (c) => c.charCodeAt(0));`,
        ...Object.entries(loaded).map(
          ([name, value]) =>
            `export const ${name} = ${"faces" in value ? `font.family(${value.faces.map(face).join(", ")})` : face(value)};`,
        ),
      ].join("\n");

      return { contents, loader: "js" };
    });
  },
};

export const startServer = (port = 0) =>
  Bun.serve({
    port,
    fetch: async (request) => {
      const path = new URL(request.url).pathname;

      if (path === "/page.js") {
        const built = await Bun.build({
          entrypoints: [`${here}/page.ts`],
          target: "browser",
          conditions: ["@svjeez/source"],
          plugins: [faces, typegpu({ include: /\/examples\/gpu-gallery\/page\.ts$/ })],
        });
        const [bundle] = built.outputs;

        if (!built.success || !bundle) {
          return new Response(built.logs.join("\n"), { status: 500 });
        }

        return new Response(bundle, { headers: { "content-type": "text/javascript" } });
      }

      if (path === "/favicon.ico") {
        return new Response(null, { status: 204 });
      }

      return path === "/"
        ? new Response(Bun.file(`${here}/index.html`))
        : new Response("not found", { status: 404 });
    },
  });

if (import.meta.main) {
  const server = startServer(Number(process.env.PORT ?? 3000));
  await Bun.write(Bun.stdout, `http://localhost:${server.port}\n`);
}
