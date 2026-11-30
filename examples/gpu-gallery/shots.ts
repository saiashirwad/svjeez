/**
 * Opens the gallery in Chrome with WebGPU at devicePixelRatio 1 and 2, takes overview, close-up, oblique, rug and wall
 * screenshots in both texture modes, prints draw ms and each tile's seam ratio, and fails (exit 1) when a panel shows a
 * paper-coloured band where its scene is dark, checked while flying back and forth near panels 1 and 3.
 * Run: bun examples/gpu-gallery/shots.ts [out dir, default $TMPDIR/svjeez-gpu-gallery] [close-up panels, default 1,3]
 */
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { startServer } from "./serve.ts";

interface Viewer {
  sheets: () => Array<{ name: string; title: string }>;
  goto: (i: number, closeness?: number) => void;
  overview: () => void;
  pose: (at: [number, number, number], yaw: number, pitch: number) => void;
  setMode: (mode: string) => void;
  setPaused: (paused: boolean) => void;
  setTime: (t: number) => void;
  setMagnifier: (on: boolean) => void;
  seams: () => Array<{ name: string; size: Array<number>; u: number | null; v: number | null }>;
  bands: () => Promise<
    Array<{ name: string; checked: number; bands: number; where: Array<Array<number>> }>
  >;
  stats: () => {
    fps: number;
    totalMs: number;
    panels: Array<{ name: string; visible: boolean; size: Array<number>; quality: number }>;
    tiles: Array<{ name: string; visible: boolean; size: Array<number>; quality: number }>;
  };
}

declare const __viewer: Viewer;

const out = process.argv[2] ?? `${tmpdir()}/svjeez-gpu-gallery`;
const close = (process.argv[3] ?? "1,3").split(",").map(Number);
await mkdir(out, { recursive: true });
const server = startServer(0);
const rows: Array<string> = [];
const problems: Array<string> = [];
const banded: Array<string> = [];
const seams: Array<string> = [];
const median = (xs: Array<number>) => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

for (const dpr of [1, 2]) {
  // --force-device-scale-factor makes the canvas backing store really 2x; deviceScaleFactor alone doesn't in headless
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: [
      "--enable-unsafe-webgpu",
      "--enable-gpu",
      "--use-angle=metal",
      "--ignore-gpu-blocklist",
      `--force-device-scale-factor=${dpr}`,
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: dpr,
  });
  const suffix = dpr === 1 ? "" : `@${dpr}x`;
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") {
      problems.push(`${m.type()}: ${m.text()} ${m.location().url}`);
    }
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  await page.goto(`http://localhost:${server.port}/`);
  await page.waitForFunction(() => "__viewer" in globalThis, null, { timeout: 120_000 });
  const settle = (ms = 1200) => page.waitForTimeout(ms);
  const shot = async (name: string) => {
    // sample draw ms over ~1 s while playing, then pause on a fixed time for the picture
    await page.evaluate(() => __viewer.setPaused(false));
    const samples: Array<number> = [];

    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(100);
      samples.push(await page.evaluate(() => __viewer.stats().totalMs));
    }

    const stats = await page.evaluate(() => __viewer.stats());
    const visible = [...stats.panels, ...stats.tiles]
      .values()
      .filter((one) => one.visible)
      .map((one) => `${one.name} ${one.size.join("x")} q${one.quality.toFixed(2)}`)
      .toArray();
    rows.push(
      `| ${name}${suffix} | ${median(samples).toFixed(2)} | ${stats.fps.toFixed(0)} | ${visible.join(", ")} |`,
    );
    await page.evaluate(() => {
      __viewer.setTime(2.5);
      __viewer.setPaused(true);
    });
    await settle(500);
    await page.screenshot({ path: `${out}/${name}${suffix}.png` });
  };

  const titles = await page.evaluate(() => __viewer.sheets());

  // band check: short S/W key presses near panels 1 and 3 change the adaptive window size every few frames
  await page.evaluate(() => __viewer.setMode("adaptive"));
  await page.mouse.click(720, 450);

  for (const panel of [0, 2]) {
    await page.evaluate((i) => __viewer.goto(i, 0.8), panel);

    for (let k = 0; k < 12; k++) {
      const key = k % 4 < 2 ? "KeyS" : "KeyW";
      await page.keyboard.down(key);
      await page.waitForTimeout(120 + 40 * (k % 3));
      await page.keyboard.up(key);
      await page.waitForTimeout(250);

      for (const p of await page.evaluate(() => __viewer.bands())) {
        if (p.bands > 0) {
          banded.push(
            `dpr ${dpr} near panel ${panel + 1} step ${k}: ${p.name} ${p.bands}/${p.checked} points in bands, e.g. uv ${JSON.stringify(p.where)}`,
          );
        }
      }
    }
  }

  for (const mode of ["adaptive", "baked-1024"]) {
    await page.evaluate((m) => __viewer.setMode(m), mode);
    await page.evaluate(() => __viewer.overview());
    await settle();
    await shot(`overview-${mode}`);

    for (const i of close) {
      await page.evaluate((n) => {
        __viewer.goto(n, 0.3);
        __viewer.setMagnifier(true);
      }, i);
      await settle();
      await shot(`close-${titles[i]?.name ?? i}-${mode}`);
      await page.evaluate(() => __viewer.setMagnifier(false));
    }

    // along the left wall, the poster seen at a grazing angle: density varies a lot across the panel
    await page.evaluate(() => __viewer.pose([-8.6, 2.9, 0.5], 0.25, 0));
    await settle();
    await shot(`oblique-${mode}`);

    // ~20 cm above the edge of the first rug looking down (rug and floor tile), and the far wall's tiles with the
    // wainscot and dado rail
    await page.evaluate(() => __viewer.pose([2.6, 0.21, -4.6], -0.5, -1.2));
    await settle();
    await shot(`rug-low-${mode}`);
    await page.evaluate(() => __viewer.pose([7, 1.5, -10.6], 0, -0.1));
    await settle();
    await shot(`wall-close-${mode}`);
  }

  seams.push(`dpr ${dpr}: ${JSON.stringify(await page.evaluate(() => __viewer.seams()))}`);

  await browser.close();
}

await server.stop();
await Bun.write(
  Bun.stdout,
  [
    `screenshots in ${out}`,
    "| shot | draw+upload ms (median) | fps | visible textures |",
    "| --- | --- | --- | --- |",
    ...rows,
    problems.length > 0 ? problems.join("\n") : "no console errors",
    // wrap step over inner step per tile raster: near 1 tiles cleanly, well above 1 is a seam
    "tile seams (u, v):",
    ...seams,
    banded.length > 0 ? `paper bands:\n${banded.join("\n")}` : "no paper bands",
    "",
  ].join("\n"),
);

if (banded.length > 0) {
  process.exit(1);
}
