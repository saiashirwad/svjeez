import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { checkPixels, renderFrames } from "svjeez/frames";
import {
  circle,
  ease,
  font,
  group,
  path,
  rect,
  scene,
  shape,
  span,
  text,
  track,
  wiggle,
} from "svjeez";
import type { Hex, Layer, SceneElement, ShapeProps, Vec } from "svjeez";
import { emitSvg } from "svjeez/render";
import type { Code, Problem } from "svjeez/render";
import { startTrace, stopTrace } from "../src/svg/traced";
import { fontFixture } from "../../../fixtures/fonts";

const made = (build: () => SceneElement, duration = 2, sources = false): string =>
  emitSvg(scene({ size: [200, 100], duration, title: "Check" }, build), { sources });

const browser = await renderFrames(
  emitSvg(
    scene({ size: [4, 4], duration: 1, title: "Probe" }, () =>
      shape({ geometry: rect(4, 4), fill: "#000000" }),
    ),
  ),
  { times: [0] },
).then(
  () => true,
  (error: unknown) => {
    if (process.env.CI) {
      throw error;
    }
    console.warn(
      `skipping check tests: ${(Error.isError(error) ? error.message : String(error)).split("\n")[0]}`,
    );

    return false;
  },
);

const sans = await font.load(fontFixture("ABeeZee-Regular"));

const findings = async (svg: string, code: Code): Promise<Array<Problem>> =>
  (await checkPixels(svg, { scheme: "light" })).problems.filter((found) => found.code === code);

const bg = () => shape({ geometry: rect(200, 100), fill: "#111111" });

const square = (x: number, y: number, extra: Partial<ShapeProps> = {}) =>
  shape({ geometry: rect(20, 20), fill: "#FFFFFF", at: [x, y], ...extra });

const label = (x: number, y: number, size: number, words: string, fill: Hex = "#FFFFFF") =>
  text({ font: sans, size, fill, at: [x, y], anchor: "top-left" }, words);

const outlineVisibleAtZeroAFillShowingAt0While = (x: number, fill?: Hex) =>
  shape({
    geometry: rect(60, 50),
    at: [x, 10],
    anchor: "top-left",
    ...(fill !== undefined && { fill }),
    stroke: { paint: "#0088FF" },
    draw: track(0).to(1, span(0.5, 1)),
  });

const blinkLoopSeamABlinkThatRepeatsAWholeNumber = (layer: Layer) =>
  made(
    () =>
      group([
        bg(),
        square(0, 10, { motion: layer }),
        shape({
          geometry: rect(5, 5),
          fill: "#FFFFFF",
          at: [150, 0],
          motion: { offset: track<Vec>([0, 0]).to([1, 0], span(0, 6)).rewind(6) },
        }),
      ]),
    12,
  );

const lostFindingsCarryTheKeyAndSourceOfAScene = () =>
  group([
    bg(),
    shape({ key: "lost", geometry: circle(6), fill: "#FFFFFF", at: [300, 30], anchor: "top-left" }),
  ]);

const cliCheckPixels = (...flags: Array<string>) =>
  Bun.spawnSync([process.execPath, join(import.meta.dir, "../src/cli.ts"), "check", ...flags]);

describe.if(browser)("checkPixels", () => {
  test("samples animations inside a nested SVG on the checked scene's clock", async () => {
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" width="160" height="90" data-playback-rate="2">
      <style>
        @keyframes appear {
          0%, 39%, 60%, 100% { opacity: 0 }
          40%, 59% { opacity: 1 }
        }
        .animated { animation: appear 1s step-end infinite }
        text { font-family: sans-serif; font-size: 18px }
      </style>
      <text x="10" y="30" data-key="fixed">First label</text>
      <svg width="160" height="90">
        <text x="12" y="32" class="animated" data-key="moving">Second label</text>
      </svg>
    </svg>`;

    const report = await checkPixels(picture, { times: [0, 0.5, 0.9], scheme: "light" });
    const overlaps = report.problems.filter(({ code }) => code === "overlap");

    expect(overlaps.map(({ times }) => times)).toEqual([[0.9]]);
  });

  test("off-canvas: an error for a part the canvas never shows, nothing for one that slides in", async () => {
    const lost = await findings(
      made(() => group([bg(), square(400, 20)])),
      "off-canvas",
    );

    expect(lost).toHaveLength(1);
    expect(lost[0]).toMatchObject({
      severity: "error",
      message: expect.stringContaining("<rect>"),
    });

    const entering = await findings(
      made(() =>
        group([
          bg(),
          square(20, 20, {
            motion: { offset: track<Vec>([-300, 0]).to([0, 0], span(0.5, 1)) },
          }),
        ]),
      ),
      "off-canvas",
    );

    expect(entering).toEqual([]);
  });

  test("off-canvas: a warning for a small part cut by the edge, nothing for a background that bleeds", async () => {
    const cut = await findings(
      made(() =>
        group([
          shape({ geometry: rect(300, 200), fill: "#111111", at: [-40, -40] }),
          shape({ geometry: rect(40, 40), fill: "#FFFFFF", at: [165, 20] }),
        ]),
      ),
      "off-canvas",
    );

    expect(cut).toHaveLength(1);
    expect(cut[0]!.severity).toBe("warning");
    expect(cut[0]!.message).toContain("<rect>");
    expect(cut[0]!.message).toContain("past the right edge");
  });

  test("text-overflow: text past the canvas or past the box it sits on, nothing for text that fits", async () => {
    const past = await findings(
      made(() =>
        group([
          bg(),
          label(150, 8, 14, "far too long for this"),
          shape({ geometry: rect(90, 30), fill: "#333333", at: [10, 50] }),
          label(15, 58, 14, "overflowing label"),
          shape({ geometry: rect(80, 30), fill: "#333333", at: [110, 50] }),
          label(120, 58, 12, "fits"),
        ]),
      ),
      "text-overflow",
    );

    expect(
      past
        .map((found) => /<text "([^"]+)">/.exec(found.message)?.[1])
        .sort((a, b) => (a ?? "").localeCompare(b ?? "")),
    ).toEqual(["far too long for this", "overflowing label"]);
    expect(past.find((found) => found.message.includes("overflowing label"))!.message).toContain(
      "<rect>",
    );
  });

  test("static: CSS keyframes whose values never change", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100"><style>@keyframes s{0%,100%{opacity:.5}}@keyframes m{0%{opacity:1}100%{opacity:.2}}.s{animation:s 2s infinite}.m{animation:m 2s infinite}</style><rect class="s" width="20" height="20"/><rect class="m" x="40" width="20" height="20"/></svg>`;
    const still = await findings(svg, "static");

    expect(still).toHaveLength(1);
    expect(still[0]!.message).toContain("none of its animated values change");
  });

  test("static: an animation on nothing, nothing for one that moves what you see", async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100"><style>@keyframes m{0%{translate:0px}100%{translate:40px}}.m{animation:m 2s infinite}</style><rect width="200" height="100" fill="#111"/><g class="m"/><rect class="m" x="50" width="20" height="20" fill="#fff"/></svg>`;
    const empty = await findings(svg, "static");

    expect(empty).toHaveLength(1);
    expect(empty[0]!.severity).toBe("warning");
    expect(empty[0]!.message).toContain("<g>");
    expect(empty[0]!.message).toContain("draws nothing");
  });

  test("visible-at-zero: shown at 0 and cut to hidden as its entrance starts, nothing for one that starts hidden", async () => {
    const flash = await findings(
      made(() =>
        group([
          bg(),
          square(0, 0, { opacity: track(1).set(0, span(1)).to(1, span(1, 0.5)) }),
          square(50, 0, { opacity: track(0).to(1, span(1, 0.5)) }),
          square(100, 0, { opacity: track(1).set(0, span(0.4)).to(1, span(1, 0.5)) }),
        ]),
      ),
      "visible-at-zero",
    );

    expect(flash).toHaveLength(1);
    expect(flash[0]).toMatchObject({ severity: "error", times: [0] });
  });

  test("visible-at-zero: a fill showing at 0 while its stroke draws in later, nothing without a fill", async () => {
    const fill = await findings(
      made(() =>
        group([
          outlineVisibleAtZeroAFillShowingAt0While(10, "#FF8800"),
          outlineVisibleAtZeroAFillShowingAt0While(110),
        ]),
      ),
      "visible-at-zero",
    );

    expect(fill).toHaveLength(1);
    expect(fill[0]!.message).toContain("fill showing at 0s");
  });

  test("loop-seam: a part that jumps when the loop restarts, nothing for one that rewinds", async () => {
    const jump = await findings(
      made(() =>
        group([
          bg(),
          square(0, 10, {
            motion: { offset: track<Vec>([0, 0]).to([60, 0], span(0, 1)) },
          }),
          square(0, 60, {
            motion: { offset: track<Vec>([0, 0]).to([60, 0], span(0, 1)).rewind(0.5) },
          }),
        ]),
      ),
      "loop-seam",
    );

    expect(jump).toHaveLength(1);
    expect(jump[0]!.message).toContain("moves 60");
  });

  test("loop-seam: a blink that repeats a whole number of times in the loop is not a seam", async () => {
    for (let i = 0; i < 12; i++) {
      expect(
        await findings(
          blinkLoopSeamABlinkThatRepeatsAWholeNumber(
            wiggle({ opacity: 0.7 }, { seed: `star-${i}`, rate: 3, curve: ease.hold, period: 6 }),
          ),
          "loop-seam",
        ),
      ).toHaveLength(0);
    }

    expect(
      await findings(
        blinkLoopSeamABlinkThatRepeatsAWholeNumber({
          opacity: track(1).to(0.5, span(6, 0.1), { curve: ease.hold }),
        }),
        "loop-seam",
      ),
    ).toHaveLength(1);
  });

  test("overlap: two texts on top of each other, nothing for a shadow copy or texts apart", async () => {
    const both = await findings(
      made(() =>
        group([
          bg(),
          label(20, 18, 16, "first"),
          label(24, 20, 16, "second"),
          label(20, 68, 16, "shadow", "#000000"),
          label(21, 69, 16, "shadow"),
          label(120, 68, 16, "apart"),
        ]),
      ),
      "overlap",
    );

    expect(both).toHaveLength(1);
    expect(both[0]!.message).toContain('<text "first"> and <text "second">');
  });

  test("a clean scene has nothing to report, and the default times run from 0 to just before the end", async () => {
    const report = await checkPixels(
      made(() =>
        group([
          bg(),
          shape({
            geometry: path().moveTo([20, 80]).lineTo([180, 80]),
            stroke: { paint: "#FFFFFF", width: 4 },
            draw: track(0).to(1, span(0.2, 1)),
          }),
        ]),
      ),
    );

    expect(report.problems).toEqual([]);
    expect(report.times[0]).toBe(0);
    expect(report.times.at(-1)!).toBeLessThan(2);
    expect(report.times.at(-1)!).toBeGreaterThan(1.9);
  });

  test("findings carry the key and source of a scene emitted with sources", async () => {
    expect(
      (await checkPixels(made(lostFindingsCarryTheKeyAndSourceOfAScene))).problems[0],
    ).toMatchObject({ code: "off-canvas" });
    expect(
      (await checkPixels(made(lostFindingsCarryTheKeyAndSourceOfAScene))).problems[0]?.key,
    ).toBe("");

    startTrace({ within: import.meta.dir });

    const traced = (() => {
      try {
        return made(lostFindingsCarryTheKeyAndSourceOfAScene, 2, true);
      } finally {
        stopTrace();
      }
    })();

    const [found] = (await checkPixels(traced)).problems;
    expect(found).toMatchObject({ code: "off-canvas", key: "lost" });
    expect(found!.source).toMatchObject({ file: expect.stringMatching(/check\.test\.ts$/) });
    expect(found!.source?.line).toBeGreaterThan(0);
  });

  test("cues pick up a short overlap between uniform samples", async () => {
    const cue = emitSvg((await import("./fixtures/check/cue-scene")).default);
    const uniform = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];

    expect((await checkPixels(cue, { times: uniform })).problems).toEqual([]);
    expect((await checkPixels(cue, { cues: [0.3] })).problems.map((found) => found.code)).toEqual([
      "overlap",
    ]);
  });

  test("svjeez check finds a short overlap in a scene model between its uniform samples", () => {
    const file = join(import.meta.dir, "fixtures/check/cue-scene.ts");
    const uniform = cliCheckPixels(
      file,
      "--json",
      "--browser",
      "--times",
      "0,0.5,1,1.5,2,2.5,3,3.5",
    );

    expect(uniform.exitCode).toBe(0);
    expect(uniform.stdout.toString()).toContain('"code": "overlap"');
  }, 60_000);

  test("svjeez check prints file:line:column findings and exits 1 on an error", () => {
    const result = cliCheckPixels(join(import.meta.dir, "fixtures/check/offscreen-scene.ts"));
    const out = result.stdout.toString();

    expect(result.exitCode).toBe(1);
    expect(out).toMatch(
      /offscreen-scene\.ts:6:\d+ {2}off-canvas {2}error: shape\(\) "dot" is outside the 100×60 canvas/,
    );
    expect(out).toContain("\n    fix: Move it onto the canvas, or remove it.");
    expect(out).toContain("1 error, 0 warnings");
  });

  test("svjeez check reads a scene model first, names nodes by key, and says each rule once", () => {
    const result = cliCheckPixels(join(import.meta.dir, "fixtures/check/model.ts"), "--json");
    const report = JSON.parse(result.stdout.toString());

    expect(result.exitCode).toBe(1);
    expect(Object.keys(report)).toEqual(["ok", "file", "scene", "problems", "lanes", "cost"]);
    expect(report.ok).toBe(false);
    expect(report.scene).toMatchObject({ duration: expect.any(Number), loop: expect.any(Boolean) });
    const problems: Array<Problem> = report.problems;
    expect(problems.filter((p) => p.severity === "error")).toEqual([
      expect.objectContaining({
        code: "off-canvas",
        key: "lost",
        source: expect.objectContaining({ line: 6 }),
        fix: "Move it onto the canvas, or remove it.",
      }),
    ]);
    expect(result.stdout.toString()).not.toMatch(/<(rect|path|circle)>/);
  });

  test("svjeez check reads the model alone by default, and --at describes the picture", () => {
    const result = cliCheckPixels(join(import.meta.dir, "fixtures/check/model.ts"), "--at", "1");

    const out = result.stdout.toString();

    expect(out).toContain("1 error, 0 warnings, 0 info; model only");
    expect(out).toContain("at 1s:");
    expect(out).toContain("dot: shown throughout; at 0s–end");
  });

  test("a scene that throws while it builds is a finding in the same shape", () => {
    const result = cliCheckPixels(join(import.meta.dir, "fixtures/check/broken.ts"), "--json");
    const report = JSON.parse(result.stdout.toString());

    expect(result.exitCode).toBe(1);
    expect(report.ok).toBe(false);
    expect(report.problems).toEqual([
      expect.objectContaining({
        code: "compile-error",
        key: "",
        message: "width is not known yet",
        source: expect.objectContaining({ line: 4 }),
      }),
    ]);
  });
});

test("checkPixels rejects bad times before it starts a browser", async () => {
  const still = made(bg);

  await expect(checkPixels(still, { times: [-1] })).rejects.toThrow(
    "checkPixels() needs finite, non-negative times, got -1.",
  );
  await expect(checkPixels(still, { times: [] })).rejects.toThrow(
    "checkPixels() needs at least one time, got an empty list.",
  );
});

const buildATraceReadsEachNodeSPlaceOffThe = () =>
  shape({ key: "box", geometry: rect(4, 4), fill: "#000000" });

test("a trace reads each node's place off the stack, and sources writes it", () => {
  startTrace({ within: import.meta.dir });

  try {
    const model = scene(
      { size: [10, 10], duration: 1, title: "Trace" },
      buildATraceReadsEachNodeSPlaceOffThe,
    );

    expect(emitSvg(model, { sources: true })).toMatch(
      new RegExp(
        `data-source="${import.meta.dir.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)}/check\\.test\\.ts:\\d+:\\d+"`,
      ),
    );
    expect(emitSvg(model)).not.toContain("data-source");
  } finally {
    stopTrace();
  }

  expect(
    emitSvg(
      scene({ size: [10, 10], duration: 1, title: "Trace" }, buildATraceReadsEachNodeSPlaceOffThe),
      { sources: true },
    ),
  ).not.toContain("data-source");
});

const cliSvjeezCheckWhenTheSceneDoesNotBuild = (...flags: Array<string>) =>
  Bun.spawnSync([process.execPath, join(import.meta.dir, "../src/cli.ts"), "check", ...flags]);

const fixtureSvjeezCheckWhenTheSceneDoesNotBuild = (name: string) =>
  join(import.meta.dir, `fixtures/check/${name}.ts`);

describe("svjeez check when the scene does not build", () => {
  test("a compile error carries the node's line, its name, and the fix as the fix", () => {
    const result = cliSvjeezCheckWhenTheSceneDoesNotBuild(
      fixtureSvjeezCheckWhenTheSceneDoesNotBuild("unpainted"),
      "--json",
    );
    const report = JSON.parse(result.stdout.toString());

    expect(result.exitCode).toBe(1);
    expect(report.problems).toEqual([
      expect.objectContaining({
        code: "compile-error",
        message: "shape() paints nothing: it has no fill and no stroke.",
        fix: "Give it a fill, as in fill={theme.text}, or a stroke, as in stroke={{ color: theme.text }}.",
        source: expect.objectContaining({ line: 4 }),
      }),
    ]);
  });

  test("two steps on one track point at the second call", () => {
    const out = cliSvjeezCheckWhenTheSceneDoesNotBuild(
      fixtureSvjeezCheckWhenTheSceneDoesNotBuild("overlap"),
    ).stdout.toString();

    expect(out).toMatch(
      /overlap\.ts:5:\d+ {2}compile-error {2}error: Two steps move this track at once: one from 0s to 1s, and another at 0\.5s/,
    );
  });

  test("--at says to fix the build first, not that the file is SVG", () => {
    const out = cliSvjeezCheckWhenTheSceneDoesNotBuild(
      fixtureSvjeezCheckWhenTheSceneDoesNotBuild("unpainted"),
      "--at",
      "1",
    ).stdout.toString();

    expect(out).toContain(
      "--at describes the scene once it builds; fix the compile error above first.",
    );
    expect(out).not.toContain("this file is SVG");
  });
});
