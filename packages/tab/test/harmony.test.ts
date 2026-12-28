import { describe, expect, test } from "bun:test";
import {
  applyTool,
  byDegree,
  chordNamed,
  format,
  keyNamed,
  labels,
  layer,
  measureTab,
  nameChords,
  parse,
  replaceText,
  scaleDegreeOf,
  select,
  when,
  within,
} from "../src/index.ts";
import type { NoteInfo, NoteLook, TabProps } from "../src/index.ts";
import { fonts } from "./arbitrary.ts";

const face = fonts[0];

if (!face) {
  throw new Error("No fixture fonts loaded.");
}

/** Every note's info, as the `notes` callback sees it. */
const infosOf = (score: string, tuning?: ReadonlyArray<string>): ReadonlyArray<NoteInfo> => {
  const seen: Array<NoteInfo> = [];
  const props: TabProps = {
    score,
    font: face,
    width: 800,
    colors: { line: "#888888", ink: "#000000", muted: "#666666", accent: "#e8751a" },
    ...(tuning && { tuning }),
    notes: (info) => {
      seen.push(info);

      return undefined;
    },
  };
  measureTab(props);

  return seen;
};

describe("chord symbols and keys", () => {
  test("read the symbols guitarists write", () => {
    expect(chordNamed("F#m7b5")).toMatchObject({ root: 6, quality: "m7b5", bass: 6 });
    expect(chordNamed("C/E")).toMatchObject({ root: 0, quality: "", bass: 4 });
    expect(chordNamed("Bbmaj7").tones).toEqual([10, 2, 5, 9]);
    expect(chordNamed("Amin")).toMatchObject({ quality: "m" });
    expect(() => chordNamed("H7")).toThrow("not a chord symbol");
    expect(chordNamed("Dmaj7#11")).toMatchObject({ quality: "maj7", tensions: [8] });
    expect(chordNamed("Bm11")).toMatchObject({ quality: "m7", tensions: [1, 4] });
    expect(chordNamed("A7(#9,b13)")).toMatchObject({ quality: "7", tensions: [0, 5] });
    expect(chordNamed("Galt").tensions).toEqual([8, 10, 1, 3]);
    expect(chordNamed("E11")).toMatchObject({ quality: "7sus4", tensions: [6] });
    expect(() => chordNamed("Cmaj7b")).toThrow("not a chord symbol");
    expect(keyNamed("F#m")).toMatchObject({ tonic: 6, minor: true });
    expect(scaleDegreeOf(60, keyNamed("Am"))).toBe("b3");
  });

  test("markers parse, format and read back, # inside a symbol isn't a comment", () => {
    const text = "@key:F#m @F#m q 2/6 4/5 @C#7 h 4/5 # a real comment\n@- q 0/1";
    const score = parse(text);

    expect(format(score)).toBe("@key:F#m @F#m q 2/6 4/5 @C#7 h 4/5 @- q 0/1 |");
    expect(parse(format(score))).toEqual(score);
    expect(() => parse("q 1/1 @Hm7 q 1/1")).toThrow("not a chord symbol");
    expect(() => parse("q 1/1 @Am")).toThrow("after the last beat");
  });
});

describe("the notes callback", () => {
  test("reads single notes against the chord in effect, until the next marker", () => {
    const infos = infosOf("@Am q 5/6 7/6 @F 8/6 @- 5/6");

    expect(infos.map((i) => i.chord?.name)).toEqual(["Am", "Am", "F", undefined]);
    expect(infos.map((i) => i.degree)).toEqual(["R", "2", "5", undefined]);
  });

  test("falls back to the chord a beat spells, and keeps both", () => {
    const [first] = infosOf("@C q 0/5+2/4+2/3+1/2");

    expect(first?.chord?.name).toBe("C");
    expect(first?.spelled?.name).toBe("Am");
    expect(infosOf("q 0/5+2/4+2/3+1/2")[0]?.chord?.name).toBe("Am");
  });

  test("gives each note its degree in the key in effect", () => {
    const infos = infosOf("@key:C q 1/2 @key:Am 1/2");

    expect(infos.map((i) => i.scaleDegree)).toEqual(["1", "b3"]);
  });
});

describe("selections keep their harmony", () => {
  const score = parse("@Am q 5/6 7/6 5/5 7/5 | @F q 8/6 10/6 @G 10/6 12/6 |");

  test("a selection's text opens with the chord it plays over", () => {
    expect(format(select(score, { from: 2, to: 4 }))).toBe("@Am q 5/5 7/5 |\n@F q 8/6 |");
  });

  test("writing that text back doesn't mark the chord twice", () => {
    const edited = replaceText(
      score,
      { from: 2, to: 4 },
      format(select(score, { from: 2, to: 4 })),
    );

    expect(format(edited.score)).toBe(format(score));
  });

  test("an edit changes harmony inside its range, never after it", () => {
    const edited = replaceText(score, { from: 1, to: 1 }, "@D7 q 5/5");

    expect(format(edited.score)).toBe(
      "@Am q 5/6 @D7 5/5 @Am 5/5 7/5 |\n@F q 8/6 10/6 @G 10/6 12/6 |",
    );
  });

  test("name chords marks each new chord the notes spell", () => {
    const named = applyTool(
      parse("q 0/5+2/4+2/3+1/2 0/5+2/4+2/3+1/2 h 3/5+2/4+0/3 | w 0/6+2/5+2/4"),
      { from: 0, to: 3 },
      ["E", "B", "G", "D", "A", "E"],
      nameChords(),
    );

    expect(format(named.score)).toBe(
      "@Am q 0/5+2/4+2/3+1/2 0/5+2/4+2/3+1/2 @C h 3/5+2/4+0/3 |\n@E5 w 0/6+2/5+2/4 |",
    );
  });
});

/** A note's info with a degree and a beat number, and nothing else set. */
const info = (degree: NoteInfo["degree"], index = 0): NoteInfo => ({
  note: { string: 1, fret: 0 },
  beat: { duration: 4, dots: 0, notes: [] },
  index,
  measure: 0,
  pitch: undefined,
  name: undefined,
  chord: undefined,
  spelled: undefined,
  degree,
  key: undefined,
  scaleDegree: undefined,
  tuning: [],
});

describe("highlights compose", () => {
  const accent = "#e8751a";
  const blue = "#0a6cff";

  test("layer merges looks field by field, later ones winning, and mark styles merge too", () => {
    const h = layer(
      () => ({ color: accent, mark: { fill: accent, shape: "pill" } }),
      () => ({ label: "R", mark: { shape: "circle" } }),
    );

    expect(h(info("R"))).toEqual({
      color: accent,
      label: "R",
      mark: { fill: accent, shape: "circle" },
    });
  });

  test("within limits a highlight to a range; byDegree picks by degree; when tests anything", () => {
    const roots = byDegree({ R: { mark: accent }, "3": { color: blue } });
    const h = within({ from: 2, to: 4 }, roots);

    expect(h(info("R", 1))).toBeUndefined();
    expect(h(info("R", 3))).toEqual({ mark: accent });
    expect(h(info("3", 3))).toEqual({ color: blue });
    expect(when((i) => i.index > 5, { opacity: 0.4 })(info("5", 6))).toEqual({
      opacity: 0.4,
    } satisfies NoteLook);
    expect(labels((i) => i.degree)(info("b3"))).toEqual({ label: "b3" });
  });
});
