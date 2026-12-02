import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { blur, circle, group, morph, rect, scene, shape, span, track } from "svjeez";
import { check, emitSvg } from "svjeez/render";
import type { LaneReport } from "svjeez/render";
import { startTrace, stopTrace } from "../src/svg/traced";

const traced = <T>(build: () => T): T => {
  startTrace({ within: import.meta.dir });

  try {
    return build();
  } finally {
    stopTrace();
  }
};

const model = traced(() =>
  scene({ size: [200, 100], duration: 4, title: "Lanes" }, () =>
    group([
      shape({ geometry: rect(200, 100), fill: "#111111" }),
      shape({
        key: "fade",
        geometry: rect(20, 20),
        fill: "#FFFFFF",
        opacity: track(0).to(1, span(0.5, 1)),
      }),
      morph(
        shape({
          key: "blob",
          geometry: rect(40, 20),
          fill: "#FF0000",
          at: [60, 20],
        }),
        shape({
          key: "blob",
          geometry: circle(12),
          fill: "#FF0000",
          at: [60, 20],
          anchor: "top-left",
        }),
        span(1, 1),
      ),
      shape({
        key: "glow",
        geometry: rect(20, 20),
        fill: "#00FF00",
        at: [140, 20],
        effects: [blur(track(8).to(2, span(0, 2)))],
      }),
    ]),
  ),
);

const find = (lanes: ReadonlyArray<LaneReport>, key: string, lane: string) =>
  lanes.find((each) => each.key === key && each.lane === lane);

describe("check(scene)", () => {
  test("reports every animated lane with its backend, source and spans", () => {
    const { lanes } = check(model);

    expect(find(lanes, "fade", "opacity")).toMatchObject({
      backend: "css",
      spans: [{ start: 0.5, duration: 1 }],
      period: 4,
    });
    expect(find(lanes, "blob", "d")).toMatchObject({ backend: "smil" });
    expect(find(lanes, "glow", "stdDeviation")).toMatchObject({
      backend: "smil",
      spans: [{ start: 0, duration: 2 }],
    });

    for (const key of ["fade", "blob", "glow"]) {
      expect(lanes.find((each) => each.key === key)?.source?.file).toBe(
        join(import.meta.dir, "check-report.test.ts"),
      );
    }
  });

  test("each span reports the line of the call that wrote it", () => {
    const { lanes } = traced(() =>
      check(
        scene({ size: [100, 100], duration: 2, title: "Spans" }, () =>
          group([
            shape({
              key: "one",
              geometry: rect(10, 10),
              fill: "#FFFFFF",
              opacity: track(0).to(1, span(0, 1)), //@one
            }),
            shape({
              key: "two",
              geometry: rect(10, 10),
              fill: "#FFFFFF",
              opacity: track(0).to(1, span(0, 1)), //@two
            }),
          ]),
        ),
      ),
    );
    const own = readFileSync(import.meta.filename, "utf8").split("\n");
    const lineOf = (tag: string) => own.findIndex((text) => text.endsWith("//@" + tag)) + 1;

    expect(find(lanes, "one", "opacity")?.spans[0]?.source?.line).toBe(lineOf("one"));
    expect(find(lanes, "two", "opacity")?.spans[0]?.source?.line).toBe(lineOf("two"));
  });

  test("a lane written twice is reported once, and a still scene has none", () => {
    const names = check(model).lanes.map((each) => `${each.key} ${each.lane}`);

    expect(new Set(names).size).toBe(names.length);
    expect(
      check(
        scene({ size: [10, 10], duration: 1, title: "Still" }, () =>
          shape({ geometry: rect(4, 4), fill: "#000000" }),
        ),
      ).lanes,
    ).toEqual([]);
  });

  test("emitting with onLane writes the same SVG as emitting without it", () => {
    const seen: Array<LaneReport> = [];

    expect(emitSvg(model, { onLane: (lane) => seen.push(lane) })).toBe(emitSvg(model));
    expect(seen.length).toBeGreaterThan(0);
  });
});

const filteredMovingFilter = (build: Parameters<typeof scene>[1]) =>
  check(scene({ size: [200, 100], duration: 4, title: "Filter" }, build)).problems.filter(
    (problem) => problem.code === "moving-filter",
  );

describe("moving-filter", () => {
  test("a blur that changes is rastered again every frame, info while the frame has room for it", () => {
    const [problem, ...rest] = check(model).problems.filter(
      (each) => each.code === "moving-filter",
    );

    expect(rest).toEqual([]);
    expect(problem).toMatchObject({ key: "glow", severity: "info", times: [0, 2] });
    expect(problem!.message).toMatch(
      /^shape\(\) "glow" has a blur that is rastered again every frame from 0s to 2s over \d+×\d+ units \(\d+% of the canvas\): its blur changes\.$/,
    );
    expect(problem!.fix).toContain("Keep the effect's parameters still");
  });

  test("a small filter is only info", () => {
    const [problem] = filteredMovingFilter(() =>
      shape({
        geometry: rect(10, 10),
        fill: "#FFFFFF",
        effects: [blur(track(1).to(2, span(0, 2)))],
      }),
    );

    expect(problem).toMatchObject({ severity: "info" });
  });

  test("a still blur is free to move, and a node moved under it is not", () => {
    expect(
      filteredMovingFilter(() =>
        shape({
          geometry: rect(40, 40),
          fill: "#FFFFFF",
          effects: [blur(4)],
          opacity: track(0).to(1, span(0, 1)),
          at: track<[number, number]>([0, 0]).to([50, 0], span(0, 1)),
        }),
      ),
    ).toEqual([]);

    const [problem] = filteredMovingFilter(() =>
      shape({
        geometry: rect(40, 40),
        fill: track<`#${string}`>("#000000").to("#FFFFFF", span(0, 1)),
        effects: [blur(4)],
      }),
    );

    expect(problem!.message).toContain("its fill changes under the effect");
  });
});

describe("cost", () => {
  test("check(scene) reports the cost of the SVG as it ships", () => {
    const { cost } = check(model);

    expect(cost!.animations).toBeGreaterThan(0);
    expect(cost!.repaint).toBeGreaterThan(0);
    // Millions of units²: one small blur rounds to 0.
    expect(cost!.filters).toBe(0);
  });
});

const cliSvjeezCheck = (...flags: Array<string>) =>
  Bun.spawnSync([process.execPath, join(import.meta.dir, "../src/cli.ts"), "check", ...flags]);

describe("svjeez check", () => {
  const file = join(import.meta.dir, "fixtures/check/lanes.ts");

  test("prints the cost line", () => {
    expect(cliSvjeezCheck(file).stdout.toString()).toMatch(
      /^cost: [\d.]+ animations?, [\d.]+ repaint, filters [\d.]+M of 21M a frame$/m,
    );
  });

  test("prints the lanes block with one line per SMIL lane", () => {
    const out = cliSvjeezCheck(file).stdout.toString();

    expect(out).toMatch(/^lanes: \d+ css, 2 smil$/m);
    expect(out).toMatch(/^ {2}smil {2}d on shape\(\) "blob" {2}.*lanes\.ts:\d+$/m);
    expect(out).toMatch(/^ {2}smil {2}stdDeviation on shape\(\) "glow" {2}.*lanes\.ts:\d+$/m);
  });

  test("--json lists the same lanes, with sources as objects", () => {
    const report = JSON.parse(cliSvjeezCheck(file, "--json").stdout.toString());

    expect(Object.keys(report)).toEqual(["ok", "file", "scene", "problems", "lanes", "cost"]);
    expect(report.ok).toBe(true);
    const lanes: Array<LaneReport> = report.lanes;
    expect(lanes.filter((lane) => lane.backend === "smil")).toHaveLength(2);
    expect(report.lanes[0].source).toEqual({
      file: expect.stringMatching(/lanes\.ts$/),
      line: expect.any(Number),
      column: expect.any(Number),
    });
  });
});
