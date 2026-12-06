import { describe, expect, test } from "bun:test";
import { byDegree, labels } from "@svjeez/tab";
import { Result } from "effect";
import { beatAtQuarter, buildLoomScore, visibleBeatSlice, visibleMeasureSlice } from "./loom.ts";
import { LONG_SONG, SONG, words } from "./score.ts";
import { computeLoomMetrics, renderLoomSvg } from "../stage/loomCanvas.ts";
import type { Highlighter } from "../registry.ts";

const STANDARD = words("E B G D A E");

const TEST_HIGHLIGHTERS: ReadonlyArray<Highlighter> = [
  { id: "roots-hex", title: "Roots hex", notes: byDegree({ R: { mark: "#AA3322" } }) },
  { id: "degrees", title: "Degrees", notes: labels("degree") },
];

describe("buildLoomScore", () => {
  test("extracts named sections and harmonic roles from SONG", () => {
    const res = buildLoomScore({
      score: SONG,
      tuning: STANDARD,
      layers: [],
      highlighters: TEST_HIGHLIGHTERS,
    });
    expect(Result.isSuccess(res)).toBe(true);
    if (!Result.isSuccess(res)) {
      return;
    }
    const loom = res.success;
    expect(loom.measures.length).toBe(20);
    expect(loom.chapters.map((c) => c.name)).toEqual(["INTRO", "VERSE", "LEAD", "BRIDGE", "OUTRO"]);
    expect(loom.chapters.map((c) => c.measure)).toEqual([1, 5, 9, 13, 17]);
    expect(loom.defaultKey?.name).toBe("Em");

    // Measure 1 beat 0: @E5 q 0/6+2/5+2/4 -> E (R = root), B (5 = neut), E (R = root)
    const first = loom.beats[0];
    expect(first?.chordChange).toBe("E5");
    expect(first?.notes.map((n) => [n.chordDegree, n.chordRole])).toEqual([
      ["R", "root"],
      ["5", "neut"],
      ["R", "root"],
    ]);

    // Measure 5 beat 0: @Em7 e 0/4 (D = b7 = ext), 2/4 (E = R = root), 0/3 (G = b3 = third)
    const verseFirst = loom.measures[4]?.firstBeat ?? 0;
    const dNote = loom.beats[verseFirst]?.notes[0];
    const eNote = loom.beats[verseFirst + 1]?.notes[0];
    const gNote = loom.beats[verseFirst + 2]?.notes[0];
    expect([dNote?.chordDegree, dNote?.chordRole]).toEqual(["b7", "ext"]);
    expect([eNote?.chordDegree, eNote?.chordRole]).toEqual(["R", "root"]);
    expect([gNote?.chordDegree, gNote?.chordRole]).toEqual(["b3", "third"]);
    expect([gNote?.scaleDegree, gNote?.scaleRole]).toEqual(["b3", "third"]);
  });

  test("respects stacked doc.layers within a beat range", () => {
    const res = buildLoomScore({
      score: SONG,
      tuning: STANDARD,
      layers: [
        { id: "roots-hex", range: { from: 0, to: 2 } },
        { id: "degrees", range: { from: 0, to: 0 } },
      ],
      highlighters: TEST_HIGHLIGHTERS,
    });
    expect(Result.isSuccess(res)).toBe(true);
    if (!Result.isSuccess(res)) {
      return;
    }
    const loom = res.success;
    expect(loom.beats[0]?.notes[0]?.layerTint?.kind).toBe("hex");
    expect(loom.beats[0]?.notes[0]?.layerLabel).toBe("R");
    // Outside beat 0..2, no layer tint applies
    expect(loom.beats[10]?.notes[0]?.layerTint).toBeUndefined();
    expect(loom.beats[10]?.notes[0]?.layerLabel).toBeUndefined();
  });

  test("virtualizes 800-measure LONG_SONG in O(visible beats) and renders bare measure numbers", () => {
    const res = buildLoomScore({
      score: LONG_SONG,
      tuning: STANDARD,
      layers: [],
      highlighters: TEST_HIGHLIGHTERS,
    });
    expect(Result.isSuccess(res)).toBe(true);
    if (!Result.isSuccess(res)) {
      return;
    }
    const loom = res.success;
    expect(loom.measures.length).toBe(800);
    expect(loom.chapters.length).toBe(40);
    expect(loom.silhouette.length).toBe(180);

    // Query a 9-quarter window around measure 400
    const midQ = loom.measures[400]?.startQ ?? 0;
    const [b0, b1] = visibleBeatSlice(loom.beats, midQ - 0.5, midQ + 9);
    const [m0, m1] = visibleMeasureSlice(loom.measures, midQ - 0.5, midQ + 9);
    expect(b1 - b0).toBeGreaterThan(0);
    expect(b1 - b0).toBeLessThan(60);
    expect(m1 - m0).toBeLessThanOrEqual(4);
    expect(beatAtQuarter(loom.beats, midQ)?.measure).toBe(400);

    const metrics = computeLoomMetrics(960, 520, 6);
    const svg = renderLoomSvg({
      score: loom,
      metrics,
      time: loom.measures[400]?.start ?? 0,
      playing: false,
      rate: 1,
      loop: null,
      selection: null,
      mode: "harmonic",
      amp: [0, 0, 0, 0, 0, 0],
      ampRole: ["neut", "neut", "neut", "neut", "neut", "neut"],
      seismoBuf: Array.from({ length: 6 }, () => new Float32Array(72)),
    });
    // Must contain bare numeral 401 and NEVER "m.401" or "m. 401"
    expect(svg).toContain(">401</text>");
    expect(svg).not.toContain("m.401");
    expect(svg).not.toContain("m. 401");
  });
});
