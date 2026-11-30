/**
 * Opens the gallery in Chrome with WebGPU at devicePixelRatio 1 and 2, takes overview, close-up, oblique, rug and wall
 * screenshots in both texture modes, prints draw ms and each tile's seam ratio, and fails (exit 1) when a panel shows a
 * paper-coloured band where its scene is dark, checked while flying back and forth near panels 1 and 3. At 2x it also
 * clicks a flight on the departures board and a station on the map and wheels the cluster's throttle, with real mouse
 * events, and takes each before and after; it fails when the pointer doesn't find the node it aimed at.
 * Run: bun examples/gpu-gallery/shots.ts [out dir, default $TMPDIR/svjeez-gpu-gallery] [close-up panels, default 1,3]
 */
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { startServer } from "./serve.ts";

interface Viewer {
  sheets: () => Array<{ name: string; title: string }>;
  screenOf: (i: number, uv: [number, number]) => [number, number];
  picked: () => { sheet: string | undefined; key: string | undefined } | undefined;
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
const interactions: Array<string> = [];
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
  // focus the page with a click on the floor, away from the sheets
  await page.mouse.click(4, 896);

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

  if (dpr === 2) {
    await page.evaluate(() => __viewer.setMode("adaptive"));
    /** Moves the mouse onto a point of sheet i, checks what the page picks there, and clicks when asked. */
    const point = async (i: number, uv: [number, number], aim: string, click: boolean) => {
      const [x, y] = await page.evaluate(([n, at]) => __viewer.screenOf(n, at), [i, uv] as const);
      await page.mouse.move(x, y);
      await page.waitForTimeout(250);
      const picked = await page.evaluate(() => __viewer.picked());
      interactions.push(`${picked?.sheet} ${picked?.key ?? "-"}${click ? " (click)" : ""}`);

      if (!picked?.key?.startsWith(aim)) {
        problems.push(
          `pointer at uv ${uv.join(", ")} on sheet ${i + 1} found ${picked?.key}, not ${aim}`,
        );
      }

      if (click) {
        await page.mouse.down();
        await page.mouse.up();
      }
    };
    const bandsAfter = async (what: string) => {
      for (const p of await page.evaluate(() => __viewer.bands())) {
        if (p.bands > 0) {
          banded.push(`after ${what}: ${p.name} ${p.bands}/${p.checked} points in bands`);
        }
      }
    };

    // departures: click the third flight, then hover the seventh (rows are 41 px apart from y 226 on a 1600 x 900 board)
    await page.mouse.move(4, 896);
    await page.evaluate(() => __viewer.goto(0, 1));
    await settle();
    await shot("interact-departures-before");
    await point(0, [0.4, (226 + 2 * 41) / 900], "row-2", true);
    await point(0, [0.4, (226 + 6 * 41) / 900], "row-6", false);
    await settle(1800);
    await bandsAfter("selecting a flight");
    await shot("interact-departures-after");

    // map: click Central, the hub at (560, 520) on the 1400 x 1400 map
    await page.mouse.move(4, 896);
    await page.evaluate(() => __viewer.goto(4, 1));
    await settle();
    await shot("interact-map-before");
    await point(4, [560 / 1400, 520 / 1400], "station-Central", true);
    await page.mouse.move(4, 896);
    await settle(1800);
    await bandsAfter("picking a station");
    await shot("interact-map-after");

    // cluster: eight wheel notches up on it
    await page.evaluate(() => __viewer.goto(2, 1));
    await point(2, [0.5, 0.5], "", false);
    await settle();
    await shot("interact-dashboard-before");
    // headless Chrome drops wheel events after a screenshot until the mouse moves again
    await point(2, [0.5, 0.55], "", false);

    for (let k = 0; k < 8; k++) {
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(60);
    }

    await settle(1800);
    await bandsAfter("raising the throttle");
    await shot("interact-dashboard-after");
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
    `picked: ${interactions.join(", ")}`,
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
