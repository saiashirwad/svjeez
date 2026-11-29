import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import {
  TOOLS,
  applyTool,
  beatsIn,
  chordOf,
  classOf,
  degreeOf,
  fingerings,
  format,
  invert,
  nameOf,
  parse,
  pitchOf,
  refinger,
  replaceText,
  reverse,
  soundOf,
  toPosition,
  transpose,
  tuningPitches,
} from "../src/index.ts";
import type { Beat } from "../src/index.ts";
import { SceneError } from "svjeez/render";

const STANDARD = ["E", "B", "G", "D", "A", "E"];
const OPEN = tuningPitches(STANDARD);

const pitchesOf = (beat: Beat | undefined) =>
  (beat?.notes ?? [])
    .flatMap((n) => {
      const pitch = soundOf(OPEN, n.string, n.fret);

      return pitch === undefined ? [] : [pitch];
    })
    .sort((a, b) => a - b);

const run = (text: string, tool: Parameters<typeof applyTool>[3], from = 0, to?: number) => {
  const score = parse(text);
  const count = score.measures.reduce((sum, m) => sum + m.beats.length, 0);

  return { before: score, ...applyTool(score, { from, to: to ?? count - 1 }, STANDARD, tool) };
};

describe("theory", () => {
  test("tunings fill in octaves downward from the high string", () => {
    expect(OPEN).toEqual([64, 59, 55, 50, 45, 40]);
    expect(tuningPitches(["D", "A", "G", "D", "A", "D"])).toEqual([62, 57, 55, 50, 45, 38]);
    expect(tuningPitches(["E", "B", "G", "D", "A", "E", "B"]).at(-1)).toBe(35);
    expect(tuningPitches(["G2", "D2", "A1", "E1"])).toEqual([43, 38, 33, 28]);
  });

  test("names and pitches agree", () => {
    expect(nameOf(pitchOf("Bb2"), { flats: true })).toBe("Bb2");
    expect(nameOf(57)).toBe("A3");
    expect(() => pitchOf("H")).toThrow("not a note name");
  });

  test("names chords and their inversions", () => {
    expect(chordOf([40, 47, 52, 56, 59, 64])?.name).toBe("E");
    expect(chordOf([45, 52, 57, 60, 64])?.name).toBe("Am");
    expect(chordOf([48, 52, 55, 58])?.name).toBe("C7");
    expect(chordOf([52, 55, 60])?.name).toBe("C/E");
    expect(chordOf([40, 47])?.name).toBe("E5");
    expect(chordOf([60, 61, 62])).toBeUndefined();
    expect(degreeOf(64, 0)).toBe("3");
    expect(degreeOf(63, 0)).toBe("b3");
  });
});

describe("fingerings", () => {
  test("finds the open E major shape first among its easy options", () => {
    const shapes = fingerings([40, 47, 52, 56, 59, 64], OPEN).map((f) =>
      f.map((n) => n.fret).join(""),
    );

    expect(shapes).toContain("001220");
  });

  test("every fingering plays its pitches, one string each, within the stretch", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: 40, max: 76 }), { minLength: 1, maxLength: 4 }),
        (pitches) => {
          for (const fingering of fingerings(pitches, OPEN)) {
            const played = fingering
              .map((n) => (OPEN[n.string - 1] ?? 0) + n.fret)
              .sort((a, b) => a - b);
            const fretted = fingering.map((n) => n.fret).filter((f) => f > 0);

            expect(played).toEqual([...pitches].sort((a, b) => a - b));
            expect(new Set(fingering.map((n) => n.string)).size).toBe(fingering.length);
            expect(fretted.length === 0 || Math.max(...fretted) - Math.min(...fretted) <= 4).toBe(
              true,
            );
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("tools", () => {
  test("a tool that throws fails as a SceneError naming it, with what it threw as the cause", () => {
    const thrown = new TypeError("boom");
    const broken = {
      id: "broken",
      title: "Broken",
      run: () => {
        throw thrown;
      },
    };

    try {
      run("q 0/1 |", broken);
      expect.unreachable();
    } catch (error_) {
      expect(error_).toBeInstanceOf(SceneError);
      expect(error_).toMatchObject({ message: 'The tool "Broken" failed.', cause: thrown });
    }
  });

  const chords =
    "q 0/6+2/5+2/4+1/3+0/2+0/1 q 3/5+2/4+0/3+1/2+0/1 h 0/5+2/4+2/3+1/2+0/1 | h 3/6+2/5+0/4+0/3+0/2+3/1 h 5/4+4/3+5/2 |";

  test("transpose moves a closed voicing by exactly its semitones", () => {
    const closed = "q 3/5+5/4+5/3+5/2+3/1 h 5/6+7/5+7/4+6/3+5/2+5/1 | h 7/4+9/3+8/2 q 10/3+12/2 |";

    fc.assert(
      fc.property(fc.integer({ min: -3, max: 7 }), (n) => {
        const { before, score } = run(closed, transpose(n));

        before.measures
          .flatMap((m) => m.beats)
          .forEach((beat, i) => {
            expect(pitchesOf(score.measures.flatMap((m) => m.beats)[i])).toEqual(
              pitchesOf(beat).map((p) => p + n),
            );
          });
      }),
    );
  });

  test("transpose keeps every chord's notes, folding what falls off the neck back on", () => {
    fc.assert(
      fc.property(fc.integer({ min: -7, max: 7 }), (n) => {
        const { before, score } = run(chords, transpose(n));

        before.measures
          .flatMap((m) => m.beats)
          .forEach((beat, i) => {
            expect(
              new Set(pitchesOf(score.measures.flatMap((m) => m.beats)[i]).map(classOf)),
            ).toEqual(
              new Set(
                pitchesOf(beat)
                  .map((p) => p + n)
                  .map(classOf),
              ),
            );
          });
      }),
    );
  });

  test("an inversion keeps the chord's notes and puts its next chord tone in the bass", () => {
    const { before, score } = run(chords, invert(1));

    before.measures
      .flatMap((m) => m.beats)
      .forEach((beat, i) => {
        const was = pitchesOf(beat);
        const now = pitchesOf(score.measures.flatMap((m) => m.beats)[i]);
        const chord = chordOf(was);
        const tones = [...new Set(was.map(classOf))].sort(
          (a, b) => classOf(a - (chord?.root ?? 0)) - classOf(b - (chord?.root ?? 0)),
        );
        const next = tones[(tones.indexOf(classOf(was[0] ?? 0)) + 1) % tones.length] ?? -1;

        expect(new Set(now.map(classOf))).toEqual(new Set(was.map(classOf)));
        expect(classOf(now[0] ?? 0)).toBe(next);
        expect(chordOf(now)?.root).toBe(chord?.root);
      });
  });

  test("an inversion never doubles a pitch in unison", () => {
    const { score } = run("q 0/6+2/5+2/4", invert(1));
    const now = pitchesOf(score.measures[0]?.beats[0]);

    expect(new Set(now).size).toBe(now.length);
    expect(classOf(now[0] ?? 0)).toBe(classOf(47));
  });

  test("an open E major turns to its first inversion, G# in the bass", () => {
    const { score } = run("w 0/6+2/5+2/4+1/3+0/2+0/1", invert(1));
    const now = pitchesOf(score.measures[0]?.beats[0]);

    expect(chordOf(now)?.name).toBe("E/G#");
  });

  test("inverting down after up brings back each chord's bass and notes", () => {
    const up = run(chords, invert(1));
    const back = applyTool(up.score, up.range, STANDARD, invert(-1));

    up.before.measures
      .flatMap((m) => m.beats)
      .forEach((beat, i) => {
        const was = pitchesOf(beat);
        const now = pitchesOf(back.score.measures.flatMap((m) => m.beats)[i]);

        expect(new Set(now.map(classOf))).toEqual(new Set(was.map(classOf)));
        expect(classOf(now[0] ?? 0)).toBe(classOf(was[0] ?? 0));
      });
  });

  test("another fingering, or another position, plays the same pitches", () => {
    for (const tool of [refinger(1), refinger(-1), toPosition(7)]) {
      const { before, score } = run("e 5/3 7/3 5/2 8/2 q 5/1+5/2 h 7/4+9/3", tool);

      before.measures
        .flatMap((m) => m.beats)
        .forEach((beat, i) => {
          expect(pitchesOf(score.measures.flatMap((m) => m.beats)[i])).toEqual(pitchesOf(beat));
        });
    }
  });

  test("a position move lands near that fret", () => {
    const { score } = run("q 5/3 7/3 5/2 8/2", toPosition(12));
    const frets = score.measures
      .flatMap((m) => m.beats)
      .flatMap((b) => b.notes.map((n) => Number(n.fret)));

    expect(Math.min(...frets)).toBeGreaterThanOrEqual(9);
  });

  test("techniques follow their notes to a new fingering", () => {
    const { score } = run("q 7/3^~ 9/3", refinger(1), 0, 0);
    const moved = score.measures[0]?.beats[0]?.notes[0];

    expect(moved).toMatchObject({ to: "slur", vibrato: true });
  });

  test("reverse plays the range backwards, and the range covers what it wrote", () => {
    const { score, range } = run("q 1/1 2/1 3/1 4/1 | q 5/1 6/1", reverse(), 2, 4);

    expect(format(score)).toBe("q 1/1 2/1 5/1 4/1 |\nq 3/1 6/1 |");
    expect(range).toEqual({ from: 2, to: 4 });
  });

  test("every built-in tool keeps the score readable", () => {
    for (const tool of TOOLS) {
      const { score } = run(chords, tool);

      expect(() => parse(format(score))).not.toThrow();
    }
  });
});

describe("replaceText", () => {
  test("one measure of text per selected measure keeps each in its measure", () => {
    const score = parse("q 1/1 2/1 3/1 4/1 | q 5/1 6/1 7/1 8/1");
    const edited = replaceText(score, { from: 2, to: 5 }, "e 9/1 9/1 | h 0/1");

    expect(format(edited.score)).toBe("q 1/1 2/1 e 9/1 9/1 |\nh 0/1 q 7/1 8/1 |");
    expect(edited.range).toEqual({ from: 2, to: 4 });
    expect(beatsIn(edited.score, edited.range)).toHaveLength(3);
  });

  test("text that does not match the measures lands in the first", () => {
    const score = parse("q 1/1 2/1 | q 3/1 4/1");
    const edited = replaceText(score, { from: 1, to: 2 }, "e 5/1 6/1 7/1");

    expect(format(edited.score)).toBe("q 1/1 e 5/1 6/1 7/1 |\nq 4/1 |");
  });

  test("rejects a range outside the score and text that does not parse", () => {
    const score = parse("q 1/1 2/1");

    expect(() => replaceText(score, { from: 1, to: 5 }, "q 1/1")).toThrow("not inside the score");
    expect(() => replaceText(score, { from: 0, to: 0 }, "q 1/1 zz")).toThrow("is not a note");
  });
});
