import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  blur,
  circle,
  ease,
  font,
  group,
  line,
  linear,
  radial,
  rect,
  scene,
  shadow,
  shape,
  span,
  text,
  tokens,
  track,
} from "svjeez";
import type { SceneElement } from "svjeez";
import { openScene } from "svjeez/frames";
import { drawList, emitSvg } from "svjeez/render";
import type { DrawList } from "svjeez/render";
import { pixels } from "./fixtures/png";
import { fontFixture } from "../../../fixtures/fonts";

const made = (title: string, build: () => SceneElement) =>
  scene({ size: [160, 120], duration: 2, title }, build);

const theme = tokens({
  light: { ink: "#1d3557", glow: "#e63946" },
  dark: { ink: "#f1faee", glow: "#a8dadc" },
});
const sans = await font.load(fontFixture("ABeeZee-Regular"));

const scenes = [
  made("Paint", () =>
    group([
      shape({
        geometry: rect(70, 50, { radius: 8 }),
        offset: [8, 8],
        fill: linear({ from: [0, 0], to: [70, 50], stops: ["#ffbe0b", theme.glow] }),
      }),
      shape({
        geometry: circle(26),
        offset: [118, 36],
        fill: radial({ center: [0, 0], radius: [26, 14], stops: ["#ffffff", theme.ink] }),
      }),
      shape({
        geometry: rect(60, 30),
        offset: [12, 76],
        fill: track<`#${string}`>("#3a86ff").to("#ff006e", span(0, 2), { curve: ease.linear }),
        fillOpacity: 0.7,
        stroke: { paint: theme.ink, width: 3, dash: [6, 4], join: "round" },
      }),
      shape({
        geometry: line([90, 100], [150, 70]),
        stroke: { paint: "#2a9d8f", width: 5, cap: "round" },
        draw: track(0).to(1, span(0, 2), { curve: ease.linear }),
      }),
    ]),
  ),
  made("Layers", () =>
    group([
      group({ opacity: 0.6, offset: [20, 20] }, [
        shape({ geometry: rect(50, 50), fill: "#e63946" }),
        shape({ geometry: circle(25), offset: [50, 50], fill: "#457b9d" }),
      ]),
      shape({
        geometry: rect(50, 50),
        offset: [100, 15],
        fill: "#2a9d8f",
        rotate: track(0).to(90, span(0, 2), { curve: ease.linear }),
        origin: "center",
        clip: circle(30),
      }),
      shape({
        geometry: rect(40, 30),
        offset: [20, 80],
        fill: "#264653",
        mask: shape({ geometry: circle(14), offset: [20, 15], fill: "#ffffff" }),
      }),
      shape({ geometry: circle(12), offset: [90, 95], fill: "#f4a261", effects: [blur(2)] }),
      shape({
        geometry: rect(24, 24),
        offset: [120, 82],
        fill: "#e9c46a",
        skew: 15,
        effects: [shadow({ offset: [3, 3], blur: 2, color: "#000000", opacity: 0.5 })],
      }),
    ]),
  ),
  made("Type", () =>
    group([
      text({ font: sans, size: 22, fill: theme.ink, offset: [10, 10] }, "Draw list"),
      text(
        { font: sans, size: 16, fill: "#e63946", letterSpacing: 2, offset: [10, 50], rotate: -6 },
        "spaced out",
      ),
      text(
        {
          font: sans,
          size: 28,
          offset: [10, 78],
          stroke: { paint: "#2a9d8f", width: 1 },
          fillOpacity: 0,
          draw: track(0).to(1, span(0, 2), { curve: ease.linear }),
        },
        "drawn",
      ),
    ]),
  ),
];

const probe = await openScene(
  emitSvg(made("Probe", () => shape({ geometry: rect(4, 4), fill: "#000000" }))),
).then(
  async (session) => {
    await session.close();

    return true;
  },
  (error: unknown) => {
    if (process.env.CI) {
      throw error;
    }
    console.warn(
      `skipping canvas tests: ${(Error.isError(error) ? error.message : String(error)).split("\n")[0]}`,
    );

    return false;
  },
);

const bundle = join(mkdtempSync(join(tmpdir(), "svjeez-canvas-")), "page.js");

if (probe) {
  const built = await Bun.build({
    entrypoints: [join(import.meta.dir, "fixtures/canvas-page.ts")],
    target: "browser",
    conditions: ["@svjeez/source"],
  });
  const [output] = built.outputs;

  if (!built.success || !output) {
    throw new Error(built.logs.join("\n"));
  }
  await Bun.write(bundle, output);
}

/** Mean absolute difference per channel, from 0 to 255. */
const meanError = (a: Uint8Array, b: Uint8Array): number => {
  const [left, right] = [pixels(a), pixels(b)];

  expect([right.width, right.height]).toEqual([left.width, left.height]);
  let sum = 0;

  for (let y = 0; y < left.height; y++) {
    for (let x = 0; x < left.width; x++) {
      const [p, q] = [left(x, y), right(x, y)];

      sum += p.reduce((total, value, i) => total + Math.abs(value - (q[i] ?? 0)), 0);
    }
  }

  return sum / (left.width * left.height * 3);
};

const errors: Array<string> = [];

afterAll(() => {
  if (errors.length > 0) {
    console.log(`canvas vs SVG mean error per channel: ${errors.join(", ")}`);
  }
});

describe.if(probe)("drawCanvas", () => {
  for (const drawn of scenes) {
    test(`matches the SVG of "${drawn.title}"`, async () => {
      const session = await openScene(emitSvg(drawn), { scheme: "light", background: "#ffffff" });

      try {
        await session.addScript(bundle);

        for (const t of [0.5, 1.5]) {
          const svg = await session.capture(t);
          const canvas = await session.evaluate(
            (list: DrawList) => globalThis.drawn(list),
            drawList(drawn, t, { scheme: "light" }),
          );
          const error = meanError(svg, Buffer.from(canvas.png, "base64"));
          errors.push(`${drawn.title}@${t}s ${error.toFixed(2)}`);
          expect(canvas.balanced).toBe(true);
          expect(error).toBeLessThan(1);
        }
      } finally {
        await session.close();
      }
    });
  }
});
