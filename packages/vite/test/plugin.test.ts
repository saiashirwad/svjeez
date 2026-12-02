import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build, createServer } from "vite";
import type { HotPayload } from "vite";
import { group, scene } from "svjeez";
import { getScene } from "../src/scene.ts";
import { appConfig } from "./app/config.ts";

const scratch = mkdtempSync(join(import.meta.dirname, ".scratch-"));

afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const label = (text: string) =>
  `export default function Label({ text }: { text: string }) {
  return <p id="label" style={{ margin: 0, font: "16px sans-serif" }}>{text} ${text}</p>;
}`;

const sizedScene = (size: number) =>
  `import { rect, scene, shape } from "svjeez";
import { label } from "./label";
export default () => scene({ size: [${size}, 100], duration: 1, title: label }, () => shape({ geometry: rect(10, 10), fill: "#3EE6D6" }));`;

const inlineScene = (title: string, extra = "") =>
  `import { enter, rect, scene, shape, span } from "svjeez";
${extra}export default scene({ size: [100, 50], duration: 1, title: "${title}" }, () =>
  shape({ geometry: rect(10, 10), fill: "#3EE6D6", motion: enter(span(0, 1)) }),
);`;

const prefixOf = (svg: string) => /class="(\w+)root"/.exec(svg)?.[1];

test("a build emits the scene and its posters, and the bundle holds only their URLs", async () => {
  const outDir = join(scratch, "dist");
  await build({ ...appConfig(), build: { outDir, emptyOutDir: true } });
  const files = readdirSync(join(outDir, "assets"));
  const svg = files.find((file) => /^basic-.*\.svg$/.test(file));
  const js = files.find((file) => file.endsWith(".js"));
  expect(svg).toBeDefined();
  expect(readFileSync(join(outDir, "assets", svg!), "utf8")).toStartWith("<svg");

  for (const scheme of ["light", "dark"]) {
    const poster = files.find(
      (file) => file.startsWith(`basic-${scheme}-`) && file.endsWith(".webp"),
    );

    expect(
      readFileSync(join(outDir, "assets", poster!))
        .subarray(8, 12)
        .toString(),
    ).toBe("WEBP");
  }

  const card = files.find((file) => /^card\.film-.*\.svg$/.test(file));
  expect(readFileSync(join(outDir, "assets", card!), "utf8")).toMatch(/<title[^>]*>Card<\/title>/);

  const bundle = readFileSync(join(outDir, "assets", js!), "utf8");
  expect(bundle).toContain(`/assets/${svg}`);
  expect(bundle).toContain(`/assets/${card}`);
  expect(bundle).not.toContain("@keyframes");
}, 180_000);

test("the dev server films a React component, and films it again when the component changes", async () => {
  const dir = join(scratch, "film");
  mkdirSync(dir);
  writeFileSync(join(dir, "main.ts"), `export { default } from "./label.film.tsx?svjeez";`);

  writeFileSync(join(dir, "Label.tsx"), label("first"));
  writeFileSync(
    join(dir, "label.film.tsx"),
    `import { film } from "@svjeez/dom";
import { component } from "@svjeez/dom/vite";
import Label from "./Label.tsx";

export default await film(component(Label, { text: "x" }), async ({ snap }) => {
  await snap("only");
}, { viewport: { width: 200, height: 40 }, onDiagnostics: () => {} });`,
  );

  const server = await createServer({
    ...appConfig(dir),
    server: { port: 0, fs: { allow: [join(import.meta.dirname, "../..")] } },
  });

  const sent: Array<HotPayload> = [];
  const send = server.environments.client.hot.send.bind(server.environments.client.hot);
  server.environments.client.hot.send = (payload: HotPayload) => (
    sent.push(payload),
    send(payload)
  );
  await server.listen();
  const origin = server.resolvedUrls!.local[0]!.replace(/\/$/, "");

  const load = async () => {
    const main = await (await fetch(`${origin}/main.ts`)).text();
    const module = await (await fetch(origin + /from "([^"]+[?&]svjeez)"/.exec(main)![1]!)).text();
    const src = /"src":\s*"([^"]+)"/.exec(module)![1]!;

    return { module, svg: await (await fetch(origin + src)).text() };
  };

  try {
    const first = await load();
    expect(first.module).toContain(`"title": "Label"`);
    expect(first.svg).toContain("first");

    sent.length = 0;
    writeFileSync(join(dir, "Label.tsx"), label("second"));

    for (
      let i = 0;
      i < 100 &&
      !sent.some((payload) => payload.type === "full-reload" || payload.type === "update");
      i++
    ) {
      await Bun.sleep(50);
    }

    const second = await load();
    expect(second.svg).toContain("second");
    expect(second.svg).not.toContain("first");
  } finally {
    await server.close();
  }
}, 120_000);

test("the dev server serves a scene and reloads it when the scene or a file it imports changes", async () => {
  const app = join(scratch, "app");
  mkdirSync(app);
  writeFileSync(join(app, "main.ts"), `export { default } from "../scene.ts?svjeez";`);
  writeFileSync(join(scratch, "label.ts"), `export const label = "first";`);

  writeFileSync(join(scratch, "scene.ts"), sizedScene(200));

  const server = await createServer({
    ...appConfig(app),
    server: { port: 0, fs: { allow: [join(import.meta.dirname, "../..")] } },
  });

  const sent: Array<HotPayload> = [];
  const send = server.environments.client.hot.send.bind(server.environments.client.hot);
  server.environments.client.hot.send = (payload: HotPayload) => (
    sent.push(payload),
    send(payload)
  );
  await server.listen();
  const origin = server.resolvedUrls!.local[0]!.replace(/\/$/, "");

  const load = async () => {
    const main = await (await fetch(`${origin}/main.ts`)).text();
    const module = await (await fetch(origin + /from "([^"]+[?&]svjeez)"/.exec(main)![1]!)).text();
    const src = /"src":\s*"([^"]+)"/.exec(module)![1]!;

    return { module, svg: await (await fetch(origin + src)).text() };
  };

  const change = async (file: string, text: string) => {
    sent.length = 0;
    writeFileSync(join(scratch, file), text);

    for (
      let i = 0;
      i < 100 &&
      !sent.some((payload) => payload.type === "full-reload" || payload.type === "update");
      i++
    ) {
      await Bun.sleep(50);
    }
    expect(sent.map((payload) => payload.type)).toContainAnyValues(["full-reload", "update"]);
  };

  try {
    const first = await load();
    await Bun.sleep(500);
    expect(first.module).toContain(`"title": "first"`);
    expect(first.svg).toContain(">first</title>");

    await change("label.ts", `export const label = "second";`);
    expect((await load()).svg).toContain(">second</title>");

    await change("scene.ts", sizedScene(300));
    expect((await load()).module).toContain(`"width": 300`);
  } finally {
    await server.close();
  }
}, 60_000);

test("serves a scene model default export as its SVG", async () => {
  const dir = join(scratch, "model");
  mkdirSync(dir);
  writeFileSync(join(dir, "main.ts"), `export { default } from "./scene.ts?svjeez";`);
  writeFileSync(
    join(dir, "scene.ts"),
    `import { circle, rect, scene, shape } from "svjeez";
export default scene({ size: [120, 80], duration: 1, title: "Model" }, () => [
  shape({ geometry: rect(120, 80), fill: "#101010" }),
  shape({ geometry: circle(10), at: [60, 40], anchor: "center", fill: "#3EE6D6" }),
]);`,
  );

  const server = await createServer({
    ...appConfig(dir),
    server: { port: 0, fs: { allow: [join(import.meta.dirname, "../..")] } },
  });

  try {
    await server.listen();
    const origin = server.resolvedUrls!.local[0]!.replace(/\/$/, "");
    const main = await (await fetch(`${origin}/main.ts`)).text();
    const module = await (await fetch(origin + /from "([^"]+[?&]svjeez)"/.exec(main)![1]!)).text();
    expect(module).toContain(`"title": "Model"`);
    expect(module).toContain(`"width": 120`);
    const src = /"src":\s*"([^"]+)"/.exec(module)![1]!;
    expect(await (await fetch(origin + src)).text()).toContain('<circle cx="60" cy="40" r="10"');
    expect(module).not.toContain("<svg");
    const { default: ssr } = await server.ssrLoadModule(join(dir, "scene.ts?svjeez"));
    expect(ssr.svg).toContain('<circle cx="60" cy="40" r="10"');
    expect(getScene(ssr)).toMatchObject({ width: 120, height: 80, title: "Model" });
  } finally {
    await server.close();
  }
}, 60_000);

test("?svjeez takes its flags in any order and names an unknown one", async () => {
  const dir = join(scratch, "flags");
  mkdirSync(dir);
  writeFileSync(
    join(dir, "scene.ts"),
    `import { circle, scene, shape } from "svjeez";
export default scene({ size: [60, 40], duration: 1, title: "Flags" }, () =>
  shape({ geometry: circle(10), at: [30, 20], anchor: "center", fill: "#3EE6D6" }),
);`,
  );

  const server = await createServer({
    ...appConfig(dir),
    server: { port: 0, fs: { allow: [join(import.meta.dirname, "../..")] } },
  });

  try {
    const load = (query: string) => server.ssrLoadModule(join(dir, `scene.ts?svjeez${query}`));
    const forward = (await load("&posters&inline")).default;
    const backward = (await load("&inline&posters")).default;

    expect(backward.posters).toBeDefined();
    expect(backward.posters).toEqual(forward.posters);
    expect(backward.svg).toBe(forward.svg);
    expect(backward.svg).toMatch(/class="s[0-9a-f]{8}root"/);
    expect((await load("&inline")).default.posters).toBeUndefined();
    expect((await load("&posters")).default.posters).toBeDefined();
    await expect(load("&postrs")).rejects.toThrow(
      'has the unknown flag "postrs". The flags of ?svjeez are &posters and &inline, in any order.',
    );
    await expect(load("&inline&nope")).rejects.toThrow('the unknown flag "nope"');
  } finally {
    await server.close();
  }
}, 60_000);

test("getScene() takes a scene model, or a function that returns one", () => {
  const model = scene({ size: [30, 20], duration: 1, title: "Made" }, () => group([]));

  expect(getScene(model)).toMatchObject({ width: 30, height: 20, title: "Made" });
  expect(getScene(() => model).svg).toBe(getScene(model).svg);
});

test("a scene imports a CommonJS package when the server environment bundles everything", async () => {
  const dir = join(scratch, "bundled");
  mkdirSync(join(dir, "node_modules/cjs-label"), { recursive: true });
  writeFileSync(
    join(dir, "node_modules/cjs-label/package.json"),
    `{"name":"cjs-label","version":"1.0.0","main":"index.js"}`,
  );
  writeFileSync(
    join(dir, "node_modules/cjs-label/index.js"),
    `Object.defineProperty(exports, "__esModule", { value: true });\nexports.label = "cjs";`,
  );
  writeFileSync(join(dir, "main.ts"), `export { default } from "./scene.ts?svjeez";`);
  writeFileSync(
    join(dir, "scene.ts"),
    `import { rect, scene, shape } from "svjeez";
import { label } from "cjs-label";
export default () => scene({ size: [100, 100], duration: 1, title: label }, () => shape({ geometry: rect(10, 10), fill: "#3EE6D6" }));`,
  );

  const config = appConfig(dir);

  const server = await createServer({
    ...config,
    ssr: { ...config.ssr, noExternal: true },
    server: { port: 0, fs: { allow: [join(import.meta.dirname, "../..")] } },
  });

  try {
    await server.listen();
    const origin = server.resolvedUrls!.local[0]!.replace(/\/$/, "");
    const main = await (await fetch(`${origin}/main.ts`)).text();
    const response = await fetch(origin + /from "([^"]+[?&]svjeez)"/.exec(main)![1]!);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`"title": "cjs"`);
  } finally {
    await server.close();
  }
}, 60_000);

test("getScene() names a ?svjeez import that has no markup", () => {
  const module = { src: "/x.svg", width: 1, height: 1, title: "", desc: "" };

  expect(() => getScene(module)).toThrow("only server code (SSR, an Astro page) gets");
});

test("getScene() names an svg with no viewBox", () => {
  expect(() => getScene("<svg></svg>")).toThrow("getScene() needs a scene whose svg has a viewBox");
});

test("an inline import carries the markup in a browser bundle, each scene with a prefix of its own", async () => {
  const dir = join(scratch, "inline");
  mkdirSync(dir);

  writeFileSync(join(dir, "a.ts"), inlineScene("A"));
  writeFileSync(join(dir, "b.ts"), inlineScene("B"));
  writeFileSync(join(dir, "own.ts"), inlineScene("Own", `export const prefix = "mine";\n`));
  writeFileSync(
    join(dir, "main.ts"),
    `import a from "./a.ts?svjeez&inline";
import b from "./b.ts?svjeez&inline";
import own from "./own.ts?svjeez&inline";
import plain from "./a.ts?svjeez";
export default { a, b, own, plain };`,
  );

  const outDir = join(scratch, "inline-dist");

  await build({
    ...appConfig(dir),
    build: {
      outDir,
      emptyOutDir: true,
      lib: { entry: join(dir, "main.ts"), formats: ["es"], fileName: "main" },
    },
  });

  const { default: made } = await import(join(outDir, "main.js"));

  expect(made.a.svg).toStartWith("<svg");
  expect(made.a).toMatchObject({ width: 100, height: 50, title: "A" });
  expect(made.a.src).toEndWith(".svg");
  expect(prefixOf(made.a.svg)).toMatch(/^s[0-9a-f]{8}$/);
  expect(prefixOf(made.b.svg)).toMatch(/^s[0-9a-f]{8}$/);
  expect(prefixOf(made.a.svg)).not.toBe(prefixOf(made.b.svg));
  expect(prefixOf(made.own.svg)).toBe("mine");
  expect(made.plain.svg).toBeUndefined();
  expect(Object.keys(made.plain).sort()).toEqual([
    "desc",
    "height",
    "posters",
    "src",
    "title",
    "width",
  ]);
}, 120_000);

test("inline imports reject pre-rendered markup whose IDs cannot be prefixed", async () => {
  const dir = join(scratch, "inline-markup");

  mkdirSync(dir);
  writeFileSync(
    join(dir, "raw.ts"),
    `export default () => '<svg viewBox="0 0 1 1"><title id="t">Raw</title></svg>';`,
  );
  writeFileSync(join(dir, "main.ts"), 'export { default } from "./raw.ts?svjeez&inline";');

  await expect(
    build({
      ...appConfig(dir),
      build: {
        outDir: join(scratch, "inline-markup-dist"),
        lib: { entry: join(dir, "main.ts"), formats: ["es"] },
      },
    }),
  ).rejects.toThrow("exports SVG markup, which can't take a prefix");
}, 120_000);

test("getScene() prefixes a scene it emits, and leaves markup it is given", () => {
  const model = scene({ size: [30, 20], duration: 1, title: "Made" }, () => group([]));

  expect(getScene(model, { prefix: "p" }).svg).toContain('class="proot"');
  expect(getScene(model).svg).not.toContain("proot");
  expect(getScene('<svg viewBox="0 0 1 1"></svg>', { prefix: "p" }).svg).toBe(
    '<svg viewBox="0 0 1 1"></svg>',
  );
});

test('a scene with a shader() compiles its "use gpu" function with the app\'s typegpu', async () => {
  const dir = join(scratch, "shader");
  mkdirSync(dir);

  writeFileSync(
    join(dir, "sky.ts"),
    `import { rect, scene, shape } from "svjeez";
import { shader } from "svjeez/fx";
import { d } from "typegpu";
export default scene({ size: [100, 50], duration: 1, title: "Sky" }, () =>
  shader(
    {
      name: "sky",
      width: 100,
      height: 50,
      inputs: { glow: 0.5 },
      fragment: (uv, input) => {
        "use gpu";
        return d.vec4f(uv.x, uv.y, input.glow, 1);
      },
    },
    shape({ geometry: rect(100, 50), fill: "#3EE6D6" }),
  ),
);`,
  );
  writeFileSync(join(dir, "main.ts"), `export { default } from "./sky.ts?svjeez&inline";`);

  const outDir = join(scratch, "shader-dist");

  await build({
    ...appConfig(dir),
    build: {
      outDir,
      emptyOutDir: true,
      lib: { entry: join(dir, "main.ts"), formats: ["es"], fileName: "main" },
    },
  });

  const { default: made } = await import(join(outDir, "main.js"));

  expect(made.svg).toContain('data-slot="sky"');
  expect(made.svg).toContain('<script type="text/wgsl">');
  expect(made.svg).toContain("svjeez_fragment");
}, 120_000);
