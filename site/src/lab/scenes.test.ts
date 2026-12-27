import { expect, test } from "bun:test";
import { discover } from "@svjeez/live";
import { linesOf } from "./a/source";
import lanternSource from "./editor/lanterns.ts?raw";
import waveSource from "./landing/wave.ts?raw";
import wave from "./landing/wave";
import pendulumSource from "./live/pendulum.ts?raw";
import { check, emitSvg } from "svjeez/render";
import meadow from "./a/meadow";
import gummies from "./b/scene";
import { INITIAL, sourceOf } from "./c/flight";
import planeSource from "./c/plane.ts?raw";
import plane from "./c/plane";
import fourier from "./d/first";
import catoid from "./e/first";
import lanterns from "./editor/lanterns";
import pendulum from "./live/pendulum";

for (const [name, create] of Object.entries({
  meadow,
  gummies,
  plane,
  fourier,
  catoid,
  lanterns,
  wave,
  pendulum,
})) {
  test(`${name} compiles to an animated SVG`, () => {
    const scene = create();

    expect(check(scene).problems.filter((problem) => problem.severity !== "info")).toEqual([]);
    expect(emitSvg(scene)).toContain("@keyframes");
  });
}

test("the flight editor reads and rewrites the scene's timing", () => {
  expect(sourceOf(INITIAL)).toBe(planeSource);
  const legs = INITIAL.legs.map((leg, i) => (i === 0 ? { ...leg, over: 1.75 } : leg));
  expect(sourceOf({ ...INITIAL, legs })).toBe(planeSource.replace("over: 1.5,", "over: 1.75,"));
});

for (const [file, source] of Object.entries({
  "wave.ts": waveSource,
  "lanterns.ts": lanternSource,
  "pendulum.ts": pendulumSource,
})) {
  test(`${file} keeps its source intact around inline controls`, () => {
    const lines = linesOf(source, discover({ [file]: source }, file));
    expect(lines.map((line) => line.pieces.map((piece) => piece.text).join("")).join("\n")).toBe(
      source,
    );
    const pieces = lines.flatMap((line) => line.pieces);
    expect(pieces.some((piece) => piece.kind === "text" && piece.tone === "keyword")).toBe(true);
    expect(pieces.some((piece) => piece.kind === "num")).toBe(true);
    expect(pieces.some((piece) => piece.kind === "color")).toBe(true);
    if (file === "lanterns.ts") {
      expect(pieces.some((piece) => piece.kind === "ease")).toBe(true);
    }
  });
}
