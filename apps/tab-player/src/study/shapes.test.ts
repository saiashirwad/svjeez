import { describe, expect, test } from "bun:test";
import { parse } from "@svjeez/tab";
import { DEMO_UPPER } from "../../server/demo.ts";
import { momentsOf } from "./harmony.ts";
import { romanOf, shapeAt, shapesOf } from "./shapes.ts";

const FOURTHS = ["F", "C", "G", "D", "A", "E"];

/** A score of the notes as "fret/string", a quarter each, over one chord; "+" joins a beat. */
const shapesIn = (symbol: string, notes: string) =>
  shapesOf(
    momentsOf(parse(`q @${symbol} ${notes}`), FOURTHS).flatMap(({ notes: played }) => played),
  );

describe("shapes", () => {
  test("a scale run inside four frets is one shape", () => {
    const [only, ...more] = shapesIn("Dmaj7", "5/4 7/4 8/4 7/3 8/3 6/3 5/3");

    expect(more).toEqual([]);
    expect(only).toMatchObject({ position: 5, shift: 0, stretches: 0, guide: undefined });
    expect(only?.fingers).toEqual([1, 3, 4, 3, 4, 2, 1]);
    expect(only?.strings).toEqual({ min: 3, max: 4 });
    expect(only?.frets).toEqual({ min: 5, max: 8 });
  });

  test("a line that needs a shift is two shapes at the right positions", () => {
    const shapes = shapesIn("Dmaj7", "5/4 6/4 7/4 8/4 12/4 13/4 14/4 15/4");

    expect(shapes.map(({ position }) => position)).toEqual([5, 12]);
    expect(shapes.map(({ notes }) => notes)).toEqual([
      [0, 1, 2, 3],
      [4, 5, 6, 7],
    ]);
    expect(shapes[1]).toMatchObject({ shift: 7, fingers: [1, 2, 3, 4], guide: undefined });
  });

  test("a fret under the first finger or over the fourth is a stretch", () => {
    const [shape] = shapesIn("Dmaj7", "6/4 7/4 8/4 9/4 5/4 6/4 7/4 8/4 9/4 10/4");

    expect(shape).toMatchObject({ position: 6, stretches: 2 });
    expect(shape?.fingers).toEqual([1, 2, 3, 4, 1, 1, 2, 3, 4, 4]);
  });

  test("a shift that stays on its string with one finger is a guide-finger shift", () => {
    const shapes = shapesIn("Dmaj7", "5/4 6/4 7/4 8/4 12/4 11/4 10/4 9/4");

    expect(shapes.map(({ position }) => position)).toEqual([5, 9]);
    expect(shapes[1]).toMatchObject({ shift: 4, fingers: [4, 3, 2, 1], guide: 4 });
  });

  test("notes of one beat share a position", () => {
    const shapes = shapesOf(
      momentsOf(parse("q @Dmaj7 5/5+7/4+6/3+8/2 | q 12/4 13/4 14/4 15/4"), FOURTHS).flatMap(
        ({ notes }) => notes,
      ),
    );

    expect(shapes.map(({ position }) => position)).toEqual([5, 12]);
    expect(shapes[0]?.notes).toEqual([0, 1, 2, 3]);
    expect(shapes[0]?.strings).toEqual({ min: 2, max: 5 });
  });

  test("an open string stays with the shape around it", () => {
    const shapes = shapesIn("Dmaj7", "5/4 0/5 7/4");

    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.fingers).toEqual([1, 0, 3]);
  });

  test("a shape is labelled by the triad it spells, else by degrees", () => {
    const [triad] = shapesIn("Dmaj7", "6/3 9/3 8/2 6/3");
    const [degrees] = shapesIn("Dmaj7", "7/4 9/3 6/3 7/3");

    expect(triad?.label).toBe("C#m triad");
    expect(degrees?.label).toBe("R 9 5 7");
  });

  test("the shape at a beat is the last one begun", () => {
    const shapes = shapesIn("Dmaj7", "5/4 7/4 12/4 14/4");

    expect([0, 1, 2, 3].map((beat) => shapeAt(shapes, beat))).toEqual([0, 0, 1, 1]);
  });

  test("a numeral for each position", () => {
    expect([5, 7, 12, 14].map(romanOf)).toEqual(["V", "VII", "XII", "14"]);
  });
});

describe("shapes of the demo pieces", () => {
  const measures = momentsOf(parse(DEMO_UPPER), FOURTHS);
  const of = (measure: number) =>
    shapesOf(measures.filter((m) => m.measure === measure).flatMap(({ notes }) => notes));

  test("every measure is a few shapes, each inside its four frets", () => {
    for (let measure = 0; measure < 9; measure++) {
      const shapes = of(measure);

      expect(shapes.length).toBeGreaterThan(0);
      expect(shapes.length).toBeLessThanOrEqual(4);

      for (const { position, frets, stretches } of shapes) {
        expect(frets.min).toBeGreaterThanOrEqual(position - 1);
        expect(frets.max).toBeLessThanOrEqual(position + 4);
        expect(stretches).toBeLessThanOrEqual(frets.max - frets.min);
      }
    }
  });

  test("the first measure is one shape in sixth position, its fifth fret a stretch", () => {
    expect(of(0)).toMatchObject([
      {
        position: 6,
        stretches: 1,
        strings: { min: 2, max: 5 },
        frets: { min: 5, max: 9 },
        label: "R 9 3 #11 5 13 7",
      },
    ]);
  });
});
