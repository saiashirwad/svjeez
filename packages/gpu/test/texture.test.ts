import { afterAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";
import type { Browser } from "playwright-core";
import typegpu from "unplugin-typegpu/bun";

// WebGPU in a headless browser needs a real Chrome and a GPU it will use; without either the test skips.
const browser: Browser | undefined = await chromium
  .launch({
    channel: "chrome",
    args: ["--enable-unsafe-webgpu", "--enable-gpu", "--use-angle=metal", "--ignore-gpu-blocklist"],
  })
  .catch((error: unknown) => {
    console.warn(`skipping vectorTexture browser test: ${String(error).split("\n")[0]}`);

    return undefined;
  });

const built = await Bun.build({
  entrypoints: [`${import.meta.dir}/fixtures/page.ts`],
  target: "browser",
  conditions: ["@svjeez/source"],
  plugins: [typegpu({ include: /packages\/gpu\/test\/fixtures\/page\.ts$/ })],
});
const [bundle] = built.outputs;

if (!built.success || !bundle) {
  throw new Error(built.logs.join("\n"));
}

const page = await browser?.newPage({ viewport: { width: 480, height: 320 } });
// a secure origin, for navigator.gpu
await page?.route("https://svjeez.local/", (route) =>
  route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }),
);
await page?.goto("https://svjeez.local/");
const gpu = await page?.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter()));

if (browser && !gpu) {
  console.warn("skipping vectorTexture browser test: no WebGPU adapter in this browser");
}

afterAll(() => browser?.close());

describe.if(gpu === true)("vectorTexture in a browser", () => {
  test("draws what the camera sees with no paper bands, as the window grows within one allocation", async () => {
    const errors: Array<string> = [];
    page?.on("pageerror", (error) => errors.push(error.message));
    await page?.addScriptTag({ content: await bundle.text(), type: "module" });
    await page?.waitForFunction(() => "shown" in globalThis, null, { timeout: 30_000 });
    // far (all of it), then nearer by small steps whose windows grow within one allocation, which a clip left on the
    // reused canvas would cut short, then elsewhere and back
    const poses = [
      [0, 4],
      [0.3, 1.1],
      [0.3, 1],
      [0.3, 0.95],
      [0.3, 0.9],
      [-0.5, 0.7],
      [0, 4],
    ] as const;
    const shots = (await page?.evaluate((all) => globalThis.shown(all), poses)) ?? [];

    expect(errors).toEqual([]);
    expect(shots).toHaveLength(poses.length);

    for (const shot of shots) {
      expect(shot.visible).toBe(true);
      expect(shot.paper).toBe(0);
    }

    // close up, the window holds about a screen of texels, not the whole scene at that density
    const close = shots[4];
    expect(close?.size[0]).toBeGreaterThan(240);
    expect(close?.size[0]).toBeLessThan(1200);
  });

  test("a new scene shows on the next update, from the same camera", async () => {
    const [before] = (await page?.evaluate(() => globalThis.shown([[0, 4]]))) ?? [];
    await page?.evaluate(() => globalThis.lighten());
    const [after] = (await page?.evaluate(() => globalThis.shown([[0, 4]]))) ?? [];

    expect(before?.paper).toBe(0);
    // the quad covers about 138 x 104 px from here, all of it white now
    expect(after?.paper).toBeGreaterThan(10_000);
  });
});
