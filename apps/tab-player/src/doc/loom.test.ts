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
    });
    // Must contain bare numeral 401 and NEVER "m.401" or "m. 401"
    expect(svg).toContain(">401</text>");
    expect(svg).not.toContain("m.401");
    expect(svg).not.toContain("m. 401");
  });

  test("detects simultaneous chords, forward/backward sweeps, and >5-fret hand-position shifts", () => {
    // 1. Jason Becker Serrana-style 5-string forward + backward C sweep (12fr)
    const serrana = "@C s 15/5 14/4 12/3 13/2 12/1 15/1p 12/1 13/2 12/3 14/4 |";
    const serranaRes = buildLoomScore({
      score: serrana,
      tuning: STANDARD,
      layers: [],
      highlighters: TEST_HIGHLIGHTERS,
    });
    expect(Result.isSuccess(serranaRes)).toBe(true);
    if (!Result.isSuccess(serranaRes)) {
      return;
    }
    const serranaShapes = serranaRes.success.shapes;
    expect(serranaShapes.length).toBe(2);
    expect(serranaShapes[0]?.kind).toBe("sweep");
    expect(serranaShapes[0]?.dir).toBe("up");
    expect(serranaShapes[0]?.baseFret).toBe(12);
    expect(serranaShapes[0]?.firstBeat).toBe(0);
    expect(serranaShapes[0]?.lastBeat).toBe(5);
    expect(serranaShapes[1]?.kind).toBe("sweep");
    expect(serranaShapes[1]?.dir).toBe("down");
    expect(serranaShapes[1]?.baseFret).toBe(12);
    expect(serranaShapes[1]?.firstBeat).toBe(6);
    expect(serranaShapes[1]?.lastBeat).toBe(9);

    // 2. Wide 6-string sweep (m.134 style: frets 10..17) splits cleanly at hand-position shift
    const wideSweep =
      "@D s r 10/6 3{ s 14/6 12/5 12/4 } s 16/4 14/4 14/3 15/2 17/1 14/1 15/2 14/3 16/4 17/5 12/5 16/4 |";
    const wideRes = buildLoomScore({
      score: wideSweep,
      tuning: STANDARD,
      layers: [],
      highlighters: TEST_HIGHLIGHTERS,
    });
    expect(Result.isSuccess(wideRes)).toBe(true);
    if (!Result.isSuccess(wideRes)) {
      return;
    }
    expect(wideRes.success.shapes.map((s) => [s.dir, s.baseFret])).toEqual([
      ["up", 10],
      ["up", 14],
      ["down", 14],
    ]);

    // 3. Joe Pass chord-melody: muted A string blocks fake barre, voice-leading renders hold & −1 bridges
    const joePass =
      "@G7 q 3/6+x/5+3/4+4/3+5/2 @G7 q 3/6+x/5+3/4+4/3+4/2 @Cmaj7 h 3/5+2/4+4/3+3/2 |";
    const passRes = buildLoomScore({
      score: joePass,
      tuning: STANDARD,
      layers: [],
      highlighters: TEST_HIGHLIGHTERS,
    });
    expect(Result.isSuccess(passRes)).toBe(true);
    if (!Result.isSuccess(passRes)) {
      return;
    }
    const passShapes = passRes.success.shapes;
    expect(passShapes.length).toBe(3);
    expect(passShapes[0]?.barre).toBeUndefined();
    expect(passShapes[0]?.isOpen).toBe(false);
    expect(passShapes[0]?.baseFret).toBe(3);
    expect(passShapes[1]?.baseFret).toBe(3);
    expect(passShapes[2]?.baseFret).toBe(2);

    const metrics = computeLoomMetrics(960, 520, 6);
    const passSvg = renderLoomSvg({
      score: passRes.success,
      metrics,
      time: 0,
      playing: false,
      rate: 1,
      loop: null,
      selection: null,
      mode: "harmonic",
      amp: [0, 0, 0, 0, 0, 0],
      ampRole: ["neut", "neut", "neut", "neut", "neut", "neut"],
    });
    expect(passSvg).toContain(">3fr</text>");
    expect(passSvg).toContain(">hold</text>");
    expect(passSvg).toContain(">−1</text>");

    const serranaSvg = renderLoomSvg({
      score: serranaRes.success,
      metrics,
      time: 0,
      playing: false,
      rate: 1,
      loop: null,
      selection: null,
      mode: "harmonic",
      amp: [0, 0, 0, 0, 0, 0],
      ampRole: ["neut", "neut", "neut", "neut", "neut", "neut"],
    });
    expect(serranaSvg).toContain("↗ 12fr");
    expect(serranaSvg).toContain("↘ 12fr");

    // 4. Pure 1D single-string / 2-string melodies produce zero spurious sweep shapes
    const oneD = "@Em7 e 0/4 2/4 0/3 2/3 s 12/1 10/1 8/1 10/1 |";
    const oneDRes = buildLoomScore({
      score: oneD,
      tuning: STANDARD,
      layers: [],
      highlighters: TEST_HIGHLIGHTERS,
    });
    expect(Result.isSuccess(oneDRes)).toBe(true);
    if (Result.isSuccess(oneDRes)) {
      expect(oneDRes.success.shapes.length).toBe(0);
    }
  });

  test("scales viewBox optically on large displays and prevents cutout clipping on 32nd-note trills", () => {
    const bigMetrics = computeLoomMetrics(1728, 960, 6);
    expect(bigMetrics.scale).toBeGreaterThan(1.5);
    expect(bigMetrics.width).toBeLessThan(1150);
    expect(bigMetrics.height).toBeLessThan(650);

    const trillRes = buildLoomScore({
      score: "t 7/1 10/1 7/1 10/1 7/1 10/1 7/1 10/1 q 9/2 |",
      tuning: STANDARD,
      layers: [],
      highlighters: TEST_HIGHLIGHTERS,
    });
    expect(Result.isSuccess(trillRes)).toBe(true);
    if (!Result.isSuccess(trillRes)) {
      return;
    }
    const svg = renderLoomSvg({
      score: trillRes.success,
      metrics: bigMetrics,
      time: 0,
      playing: false,
      rate: 1,
      loop: null,
      selection: null,
      mode: "harmonic",
      amp: [0, 0, 0, 0, 0, 0],
      ampRole: ["neut", "neut", "neut", "neut", "neut", "neut"],
    });
    // Fret numerals have see-through backgrounds: cutouts mask only the string lines inside <mask id="stringMask">
    expect(svg).toContain('<mask id="stringMask" maskUnits="userSpaceOnUse"');
    expect(svg).toContain('mask="url(#stringMask)"');
    expect(svg).not.toContain('rx="3" fill="var(--s-bg)"');
    expect(svg).toContain(">7</text>");
    expect(svg).toContain(">10</text>");
  });
});
