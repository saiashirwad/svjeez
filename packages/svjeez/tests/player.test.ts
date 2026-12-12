import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import type { Browser, Page } from "playwright-core";
import { rect, scene, shape, tokens } from "svjeez";
import { emitSvg } from "svjeez/render";

const page_ = tokens({
  light: { ink: "#111111" },
  dark: { ink: "#eeeeee" },
});

const SCENE = emitSvg(
  scene({ size: [40, 40], duration: 2, title: "Card", theme: page_ }, () =>
    shape({ geometry: rect(40, 40), fill: page_.ink }),
  ),
);

const POSTER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#336699"/></svg>')}`;

let browser: Browser;
let library = "";

beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), "svjeez-player-"));
  const entry = join(dir, "entry.ts");
  writeFileSync(
    entry,
    `import * as lib from ${JSON.stringify(join(import.meta.dir, "../src/page.ts"))};\n(globalThis as any).lib = lib;\n`,
  );
  const built = await Bun.build({ entrypoints: [entry], target: "browser", format: "iife" });
  library = await built.outputs[0]!.text();
  browser = await chromium.launch();
});

afterAll(() => browser.close());

const open = async (
  html: string,
  reducedMotion: "no-preference" | "reduce" = "no-preference",
): Promise<Page> => {
  const page = await browser.newPage({ colorScheme: "light", reducedMotion });
  await page.route("http://player.test/scene.svg", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: SCENE }),
  );
  await page.route("http://player.test/", (route) =>
    route.fulfill({ contentType: "text/html", body: `<!doctype html><body>${html}</body>` }),
  );
  await page.goto("http://player.test/");
  await page.addScriptTag({ content: library });

  return page;
};

const IMG = '<img id="a" data-live="/scene.svg" width="40" height="40" style="display:block">';

const run = (page: Page, code: string) =>
  page.evaluate<string | undefined>(`(async () => { ${code} })()`);

const IMAGE = 'document.getElementById("a")';

test("player fade durations are seconds at the API boundary", async () => {
  const page = await open(IMG);
  await run(
    page,
    `
    globalThis.durations = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function(frames, options) {
      durations.push(options.duration);
      return animate.call(this, frames, options);
    };
    globalThis.scene = lib.player(${IMAGE}, { poster: () => ${JSON.stringify(POSTER)}, fade: 0.125 });
  `,
  );
  await page.waitForFunction(`${IMAGE}.dataset.state === "still"`);
  await run(page, "await scene.play(); await scene.stop({ fade: true });");
  expect(await page.evaluate("durations")).toContain(125);
  await page.close();
});

const text = (page: Page, src: string) =>
  page.evaluate((url) => fetch(url).then((response) => response.text()), src);

test("a player shows its poster when it comes near, plays the plain file, and goes back to the poster", async () => {
  const page = await open(IMG);

  await run(
    page,
    `globalThis.scene = lib.player(${IMAGE}, { poster: () => ${JSON.stringify(POSTER)}, near: 0 });`,
  );
  await page.waitForFunction(`${IMAGE}.dataset.state === "still"`);

  expect(await run(page, `return ${IMAGE}.src;`)).toBe(POSTER);

  await run(page, "await scene.play();");

  expect(await run(page, `return ${IMAGE}.src;`)).toBe("http://player.test/scene.svg");
  expect(await run(page, `return ${IMAGE}.dataset.state;`)).toBe("live");

  await run(page, "await scene.stop({ fade: false });");

  expect(await run(page, `return ${IMAGE}.src;`)).toBe(POSTER);
  await page.close();
});

test("a look in another scheme than the OS's pins the scene to it", async () => {
  const page = await open(IMG);

  await run(
    page,
    `globalThis.scene = lib.player(${IMAGE}, { look: () => ({ scheme: "dark" }) }); await scene.play();`,
  );
  const src = String(await run(page, `return ${IMAGE}.src;`));

  expect(src.startsWith("blob:")).toBe(true);
  expect(await text(page, src)).toContain("(max-width: -1px)");
  await page.close();
});

test("a look with a theme repaints the scene, and refresh follows a change of look", async () => {
  const page = await open(IMG);

  await run(
    page,
    `globalThis.recolor = false;
     const mine = (markup) => markup.includes("--ink") ? { ink: { kind: "token", name: "ink", light: "#123456", dark: "#123456" } } : undefined;
     globalThis.scene = lib.player(${IMAGE}, { look: () => ({ scheme: "light", theme: globalThis.recolor ? mine : undefined }) });
     await scene.play();`,
  );

  expect(await run(page, `return ${IMAGE}.src;`)).toBe("http://player.test/scene.svg");

  await run(page, "globalThis.recolor = true; await scene.refresh();");
  const src = String(await run(page, `return ${IMAGE}.src;`));

  expect(src.startsWith("blob:")).toBe(true);
  expect(await text(page, src)).toContain("#123456");
  await page.close();
});

test("an adopted img keeps playing its own file", async () => {
  const page = await open('<img id="a" src="/scene.svg" width="40" height="40">');

  expect(
    await run(
      page,
      `await lib.player(${IMAGE}, { adopt: true }).ready; return ${IMAGE}.getAttribute("src");`,
    ),
  ).toBe("/scene.svg");
  await page.close();
});

test("an adopted img shows the chosen scheme's poster under reduced motion", async () => {
  const page = await open('<img id="a" src="/scene.svg" width="40" height="40">', "reduce");
  await run(
    page,
    `globalThis.scheme = "dark";
     globalThis.scene = lib.player(${IMAGE}, {
       adopt: true,
       look: () => ({ scheme }),
       poster: (side) => ${JSON.stringify(POSTER)} + "#" + side
     });
     await scene.ready;`,
  );
  expect(await run(page, `return ${IMAGE}.src;`)).toBe(`${POSTER}#dark`);
  await run(page, 'globalThis.scheme = "light"; await scene.refresh();');
  expect(await run(page, `return ${IMAGE}.src;`)).toBe(`${POSTER}#light`);
  await page.close();
});

test("under reduced motion, playing shows the still", async () => {
  const page = await open(IMG, "reduce");

  await run(
    page,
    `globalThis.scene = lib.player(${IMAGE}, { poster: () => undefined }); await scene.play();`,
  );

  expect(await run(page, `return ${IMAGE}.dataset.state;`)).toBe("still");
  await page.close();
});

test("the fading frame stays aligned with a translated scene", async () => {
  const page = await open(`<div style="position:relative;width:320px;height:100px">${IMG}</div>`);
  await run(
    page,
    `const img = ${IMAGE};
     Object.assign(img.style, { position: "absolute", left: "50%", translate: "-50% 8px" });
     const scene = lib.player(img, { poster: () => ${JSON.stringify(POSTER)}, fade: 60 });
     await scene.play();
     await scene.stop();`,
  );
  expect(await page.locator('span[aria-hidden="true"]').boundingBox()).toEqual(
    await page.locator("#a").boundingBox(),
  );
  await page.close();
});

test("a cancelled fade removes its veil and revokes the old frame", async () => {
  const page = await open(IMG);

  await run(
    page,
    `globalThis.scene = lib.player(${IMAGE}, {
      look: () => ({ scheme: "dark" }),
      poster: () => ${JSON.stringify(POSTER)},
      fade: 60
    });`,
  );
  await page.waitForFunction(`${IMAGE}.src === ${JSON.stringify(POSTER)}`);
  await run(page, `await scene.play(); globalThis.oldFrame = ${IMAGE}.src; await scene.stop();`);
  expect(await page.locator('span[aria-hidden="true"]').count()).toBe(1);
  expect(await run(page, "return oldFrame;")).toStartWith("blob:");

  await run(page, "document.getAnimations().forEach((animation) => animation.cancel());");
  await page.waitForFunction('!document.querySelector("span[aria-hidden]")');
  expect(await run(page, "return fetch(oldFrame).then(() => 'available', () => 'revoked');")).toBe(
    "revoked",
  );
  await page.close();
});

test("a failed automatic still reports the error without an unhandled rejection", async () => {
  const page = await open(IMG);

  await run(
    page,
    `globalThis.errors = [];
     globalThis.rejections = [];
     addEventListener("error", (event) => {
       errors.push(event.message);
       event.preventDefault();
     });
     addEventListener("unhandledrejection", (event) => {
       rejections.push(String(event.reason));
       event.preventDefault();
     });
     lib.player(${IMAGE}, { poster: () => { throw new Error("poster failed"); } });`,
  );
  await page.waitForFunction("errors.length + rejections.length > 0");

  expect(await page.evaluate("errors")).toEqual(["Uncaught Error: poster failed"]);
  expect(await page.evaluate("rejections")).toEqual([]);
  await page.close();
});

test("a player loads a new picture in an img inside the document, never a detached one", async () => {
  const page = await open(IMG);

  await run(
    page,
    `globalThis.seen = [];
     new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
       if (node.tagName === "IMG") seen.push({ src: node.getAttribute("src"), attached: node.isConnected });
     }))).observe(document.body, { childList: true });
     globalThis.scene = lib.player(${IMAGE}, { poster: () => ${JSON.stringify(POSTER)} });
     await scene.play();`,
  );
  const seen = await page.evaluate<Array<{ src: string | null; attached: boolean }>>("seen");

  // Safari keeps an SVG first loaded by a detached `new Image()` in the light scheme and stopped.
  expect(seen.map(({ src }) => src)).toContain("/scene.svg");
  expect(await page.locator('img[aria-hidden="true"]').count()).toBe(0);
  await page.close();
});

test("once the OS scheme leaves the one the page started in, refresh pins the scene to the new one", async () => {
  const page = await open(IMG);

  await run(page, `globalThis.scene = lib.player(${IMAGE}); await scene.play();`);
  expect(await run(page, `return ${IMAGE}.getAttribute("src");`)).toBe("/scene.svg");

  await page.emulateMedia({ colorScheme: "dark" });
  await run(page, "await scene.refresh();");
  const src = String(await run(page, `return ${IMAGE}.src;`));

  // Safari never moves an SVG img that is already showing to the new scheme, so the plain file can't follow it.
  expect(src.startsWith("blob:")).toBe(true);
  expect(await text(page, src)).toContain("(max-width: -1px)");
  await page.close();
});
