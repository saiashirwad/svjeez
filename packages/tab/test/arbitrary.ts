import fc from "fast-check";
import { font } from "svjeez";
import type { Font } from "svjeez";
import type {
  Beat,
  Duration,
  Measure,
  Note,
  NoteInfo,
  NoteLook,
  Score,
  Tuplet,
} from "../src/index.ts";
import { fontFixture } from "../../../fixtures/fonts.ts";
import type { FixtureFont } from "../../../fixtures/fonts.ts";

const FONTS: ReadonlyArray<FixtureFont> = [
  "JetBrainsMono",
  "SpaceMono-Regular",
  "ArchivoBlack-Regular",
  "ABeeZee-Regular",
];

export const fonts: ReadonlyArray<Font> = await Promise.all(
  FONTS.map(async (name) => font(await Bun.file(fontFixture(name)).bytes())),
);

const NAMES = [
  "E",
  "A",
  "D",
  "G",
  "B",
  "C",
  "F",
  "Eb",
  "Ab",
  "Db",
  "Gb",
  "Bb",
  "C#",
  "F#",
  "G#",
  "C#3",
  "Bb2",
  "F#1",
] as const;
const DURATIONS: ReadonlyArray<Duration> = [1, 2, 4, 8, 16, 32];

const noteOf = (strings: number): fc.Arbitrary<Note> =>
  fc
    .record({
      string: fc.integer({ min: 1, max: strings }),
      fret: fc.oneof(
        { weight: 8, arbitrary: fc.integer({ min: 0, max: 24 }) },
        { weight: 1, arbitrary: fc.integer({ min: 25, max: 36 }) },
        { weight: 1, arbitrary: fc.constant("x" as const) },
      ),
      kind: fc.constantFrom("plain", "plain", "plain", "plain", "ghost", "harmonic", "tied"),
      to: fc.constantFrom(undefined, undefined, undefined, "slur" as const, "slide" as const),
      bend: fc.constantFrom(undefined, undefined, undefined, undefined, 0.5, 1, 1.5),
      vibrato: fc.constantFrom(false, false, false, true),
    })
    .map(({ string, fret, kind, to, bend, vibrato }) => ({
      string,
      fret,
      ...(kind === "ghost" && { ghost: true }),
      // A harmonic needs a fret to touch; a dead note has none.
      ...(kind === "harmonic" && fret !== "x" && { harmonic: true }),
      ...(kind === "tied" && { tied: true }),
      ...(to && { to }),
      ...(bend !== undefined && { bend }),
      ...(vibrato && { vibrato: true }),
    }));

const notesOf = (strings: number) =>
  fc.oneof(
    { weight: 1, arbitrary: fc.constant<ReadonlyArray<Note>>([]) },
    {
      weight: 5,
      arbitrary: fc.uniqueArray(noteOf(strings), {
        selector: (n) => n.string,
        minLength: 1,
        maxLength: strings,
      }),
    },
  );

const beatOf = (strings: number): fc.Arbitrary<ReadonlyArray<Beat>> =>
  fc
    .record({
      duration: fc.constantFrom(...DURATIONS),
      dots: fc.constantFrom(0, 0, 0, 0, 1, 1, 2),
      notes: notesOf(strings),
      chord: fc.constantFrom(
        undefined,
        undefined,
        undefined,
        undefined,
        "Am7",
        "C",
        "F#m7b5",
        "Bbmaj7",
        "G/B",
        "-",
      ),
      key: fc.constantFrom(undefined, undefined, undefined, undefined, undefined, "E", "F#m"),
    })
    .map(({ chord, key, ...beat }) => [
      { ...beat, ...(chord !== undefined && { chord }), ...(key !== undefined && { key }) },
    ]);

const tupletOf = (strings: number): fc.Arbitrary<ReadonlyArray<Beat>> =>
  fc.constantFrom(3, 5, 6).chain((count) => {
    const tuplet: Tuplet = { count, in: count === 3 ? 2 : 4 };

    return fc
      .tuple(
        fc.constantFrom<Duration>(4, 8, 16),
        fc.array(notesOf(strings), { minLength: count, maxLength: count }),
      )
      .map(([duration, notes]) =>
        notes.map((n): Beat => ({ duration, dots: 0, tuplet, notes: n })),
      );
  });

const measureOf = (strings: number): fc.Arbitrary<Measure> =>
  fc
    .array(
      fc.oneof(
        { weight: 6, arbitrary: beatOf(strings) },
        { weight: 1, arbitrary: tupletOf(strings) },
      ),
      {
        minLength: 1,
        maxLength: 8,
      },
    )
    .chain((groups) =>
      fc
        .constantFrom(undefined, undefined, undefined, 1, 1.5, 2, 3.25)
        .map((width) => ({ beats: groups.flat(), ...(width !== undefined && { width }) })),
    );

export interface Case {
  readonly score: Score;
  readonly size: number;
  readonly width: number;
  readonly font: number;
  readonly tuning: ReadonlyArray<string>;
  /** Which `notes` callback restyles the tab: none, degree labels, note names, or a marker on every note. */
  readonly decor: 0 | 1 | 2 | 3;
}

/** A `notes` callback for each `Case.decor`, so random tabs also try custom labels and markers. */
export const decorOf = (
  decor: Case["decor"],
): ((info: NoteInfo) => NoteLook | undefined) | undefined =>
  decor === 0
    ? undefined
    : (info) =>
        decor === 1
          ? info.degree && { label: info.degree, mark: "#e8751a" }
          : decor === 2
            ? info.name === undefined
              ? undefined
              : {
                  label: info.name,
                  color: "#0a6cff",
                  mark: { edge: "#0a6cff", shape: "underline" },
                }
            : {
                mark: {
                  fill: "#2fa84f",
                  shape: (["pill", "box", "circle"] as const)[info.index % 3] ?? "pill",
                  edgeWidth: 1.5,
                },
              };

export const caseOf: fc.Arbitrary<Case> = fc
  .record({
    size: fc.integer({ min: 8, max: 24 }),
    width: fc.integer({ min: 160, max: 1400 }),
    font: fc.integer({ min: 0, max: FONTS.length - 1 }),
    tuning: fc.array(fc.constantFrom(...NAMES), { minLength: 1, maxLength: 9 }),
    decor: fc.constantFrom<Case["decor"]>(0, 0, 1, 2, 3),
  })
  .chain((c) =>
    fc
      .array(measureOf(c.tuning.length), { minLength: 1, maxLength: 6 })
      .map((measures) => ({ ...c, score: { measures } })),
  );
