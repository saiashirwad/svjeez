import { expect, test } from "bun:test";
import { typeset } from "../src/chordset.ts";
import { fonts } from "./arbitrary.ts";

const face = fonts[0]!;
const kinds = (name: string) =>
  typeset(face, name, 12).pieces.map((p) => (p.kind === "text" ? p.text : p.mark));

test("chord symbols are typeset with real accidentals and signs", () => {
  expect(kinds("F#m/A")).toEqual(["F", "sharp", "m", "/", "A"]);
  expect(kinds("Bbmaj7")).toEqual(["B", "flat", "major7", "7"]);
  expect(kinds("Asus4/E")).toEqual(["A", "sus4", "/", "E"]);
  expect(kinds("C#m7b5")).toEqual(["C", "sharp", "halfDim"]);
  expect(kinds("G7#11")).toEqual(["G", "7", "sharp", "11"]);
  expect(kinds("Bdim")).toEqual(["B", "dim"]);
  expect(kinds("Caug")).toEqual(["C", "aug"]);
});

test("text that is not a chord symbol stays plain", () => {
  expect(kinds("N.C.")).toEqual(["N.C."]);
  expect(typeset(face, "B5/F#", 12).width).toBeGreaterThan(typeset(face, "B5", 12).width);
});
