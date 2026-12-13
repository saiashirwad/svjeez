/**
 * Tab text as a lens over a piece: what agents and the in-place editor read and write. Frets are written for the
 * piece's tuning and read back as pitches; the string each note was written on is kept as its pin. Every measure names
 * its own note value, so one reads alone. Also the notes lens (pitches instead of frets) and lead sheets.
 */
import { format, leadsheet, parse, parseNotes } from "@svjeez/tab";
import type { NotesOptions, Score } from "@svjeez/tab";
import { Data, Result, Schema } from "effect";
import { renderOf } from "./fret.ts";
import {
  addOffsets,
  harmonyAt,
  lengthOfBeat,
  MeasureContent,
  newMeasureId,
  Piece,
  resolveSpan,
  STANDARD,
  timeline,
  ZERO,
} from "./piece.ts";
import type { Beat, HarmonyMark, KeyMark, Meter, Pitch, Span } from "./piece.ts";

/** Text that doesn't read as measures, and why, with the measure it is in. */
export class TextError extends Data.TaggedError("TextError")<{ readonly message: string }> {}

/** The note value tokens. */
const VALUE = /^[whqest]\.*$/;
/** Tokens that are not beats: values, tuplet braces, barlines and markers. */
const NOT_BEAT = /^(?:[whqest]\.*|\d+\{|\}|\||@\S*)$/;

/** Cuts text into tokens as @svjeez/tab's parse does: comments gone, braces and barlines apart. */
const tokensOf = (text: string): ReadonlyArray<string> =>
  text
    .replaceAll(/(^|\s)#.*$/gm, "$1")
    .replaceAll(/(\d+)\{/g, " $1{ ")
    .replaceAll(/[}|]/g, " $& ")
    .split(/\s+/)
    .filter((token) => token !== "");

export interface ReadOptions {
  /**
   * Whether a note value carries across barlines into a measure that names none, as in older tab text read as a
   * whole piece. Default false: a measure that starts without a value is an error, so each measure reads alone.
   */
  readonly carry?: boolean;
}

/**
 * Rewrites the model's own tokens into ones @svjeez/tab reads: `@N.C.` as `@-`, and `/` (a rhythm slash) as a
 * rest, noting which beats were slashes as "measure:beat". Checks every measure names its note value.
 */
const prepare = (text: string, { carry = false }: ReadOptions) => {
  const slashes = new Set<string>();
  const out: Array<string> = [];
  let measure = 0;
  let beat = 0;
  let valued = false;

  for (const token of tokensOf(text)) {
    if (token === "|") {
      measure += beat > 0 ? 1 : 0;
      valued = beat > 0 ? false : valued;
      beat = 0;
    } else if (VALUE.test(token)) {
      valued = true;
    } else if (!NOT_BEAT.test(token)) {
      if (!carry && !valued) {
        return Result.fail(
          new TextError({
            message: `Measure ${measure + 1} starts without a note value: write one (w h q e s t, with . for a dot) before its first beat, as every measure names its own.`,
          }),
        );
      }
      if (token === "/") {
        slashes.add(`${measure}:${beat}`);
      }
      beat++;
    }
    out.push(token === "@N.C." ? "@-" : token === "/" ? "r" : token);
  }
  return Result.succeed({ text: out.join(" "), slashes });
};

const decodeContents = Schema.decodeUnknownResult(Schema.Array(MeasureContent));

/** A parsed string/fret score as measure contents: frets back to pitches on the tuning, each note pinned to its string or not. */
const contentsOf = (
  score: Score,
  tuning: ReadonlyArray<Pitch>,
  slashes: ReadonlySet<string>,
  pin: boolean,
): Result.Result<ReadonlyArray<MeasureContent>, TextError> => {
  const problems: Array<string> = [];
  const contents = score.measures.map((measure, m): MeasureContent => {
    let at = ZERO;
    const harmony: Array<HarmonyMark> = [];
    const keys: Array<KeyMark> = [];
    const beats = measure.beats.map((tabBeat, b): Beat => {
      if (tabBeat.chord !== undefined) {
        harmony.push({ at, chord: tabBeat.chord === "-" ? "N.C." : tabBeat.chord });
      }
      if (tabBeat.key !== undefined) {
        keys.push({ at, key: tabBeat.key });
      }
      const beat: Beat = {
        duration: {
          value: tabBeat.duration,
          dots: tabBeat.dots,
          ...(tabBeat.tuplet && { tuplet: { count: tabBeat.tuplet.count, in: tabBeat.tuplet.in } }),
        },
        notes: tabBeat.notes.flatMap((note) => {
          const open = tuning[note.string - 1];

          if (open === undefined) {
            problems.push(
              `Measure ${m + 1} has a note on string ${note.string}, but the tuning has ${tuning.length} strings.`,
            );

            return [];
          }
          return [
            {
              pitch:
                note.fret === "x" ? { dead: true as const, string: note.string } : open + note.fret,
              ...(pin && note.fret !== "x" && { string: note.string }),
              ...(note.tied && { tied: true }),
              ...(note.ghost && { ghost: true }),
              ...(note.harmonic && { harmonic: true }),
              ...(note.to && { to: note.to }),
              ...(note.bend !== undefined && { bend: note.bend }),
              ...(note.vibrato && { vibrato: true }),
            },
          ];
        }),
        ...(slashes.has(`${m}:${b}`) && { slash: true }),
      };
      at = addOffsets(at, lengthOfBeat(beat));

      return beat;
    });

    return { beats, harmony, keys, ...(measure.width !== undefined && { width: measure.width }) };
  });

  return problems.length > 0
    ? Result.fail(new TextError({ message: problems.join("\n") }))
    : Result.mapError(
        decodeContents(contents),
        (error) => new TextError({ message: error.message }),
      );
};

/** Runs @svjeez/tab's reader, turning what it throws into a TextError. */
const reading = <A>(read: () => A): Result.Result<A, TextError> =>
  Result.try({
    try: read,
    catch: (cause) =>
      new TextError({ message: cause instanceof Error ? cause.message : String(cause) }),
  });

/**
 * Reads tab text (the form `formatText` writes) as measures for a tuning: beats with pitches, each note pinned to the
 * string it was written on, chord marks (`@Am7`, `@N.C.`), key marks (`@key:F`) and widths. `/` is a rhythm
 * slash. Turn the result into ops with `replacing` (./ops.ts).
 */
export const readText = (
  text: string,
  tuning: ReadonlyArray<Pitch>,
  options: ReadOptions = {},
): Result.Result<ReadonlyArray<MeasureContent>, TextError> =>
  Result.flatMap(prepare(text, options), ({ text: prepared, slashes }) =>
    Result.flatMap(
      reading(() => parse(prepared)),
      (score) => contentsOf(score, tuning, slashes, true),
    ),
  );

/**
 * Reads pitch text (`@Dm7 e D4 F4 A4 C5 |`, as @svjeez/tab's `parseNotes`) as measures for a tuning. Notes are
 * left free to be fretted for whatever tuning comes, unless `near` or `strings` asks where to play them: then they
 * are pinned where `parseNotes` fingered them.
 */
export const readNotes = (
  text: string,
  tuning: ReadonlyArray<Pitch>,
  options: NotesOptions & ReadOptions = {},
): Result.Result<ReadonlyArray<MeasureContent>, TextError> =>
  Result.flatMap(prepare(text, options), ({ text: prepared, slashes }) =>
    Result.flatMap(
      reading(() =>
        parseNotes(prepared, tuning, {
          ...(options.near !== undefined && { near: options.near }),
          ...(options.strings !== undefined && { strings: options.strings }),
        }),
      ),
      (score) =>
        contentsOf(
          score,
          tuning,
          slashes,
          options.near !== undefined || options.strings !== undefined,
        ),
    ),
  );

/**
 * A piece, or a span of it, as tab text: one measure a line, each opening with its note value, frets for the piece's
 * tuning. The first measure opens with the chord and key in effect there, so the text says what it plays over. A span
 * is written as the whole measures it touches; nothing for an orphaned span.
 */
export const formatText = (piece: Piece, span?: Span): string | undefined => {
  const resolved = span
    ? resolveSpan(timeline(piece), span)
    : { measures: { from: 0, to: piece.measures.length - 1 } };

  if (resolved === "orphaned") {
    return undefined;
  }
  const { from, to } = resolved.measures;
  const measures = renderOf(piece).score.measures.slice(from, to + 1);
  const first = piece.measures[from];
  const context = first ? harmonyAt(piece, { measure: first.id, at: ZERO }) : undefined;
  const [head, ...rest] = measures;
  const opening = head?.beats[0];
  const withContext =
    head && opening
      ? [
          {
            ...head,
            beats: [
              {
                ...opening,
                ...(opening.chord === undefined &&
                  context?.chord !== undefined && { chord: context.chord }),
                ...(opening.key === undefined &&
                  context?.key !== undefined && { key: context.key }),
              },
              ...head.beats.slice(1),
            ],
          },
          ...rest,
        ]
      : measures;

  return format({ measures: withContext })
    .split("\n")
    .map((line, m) => {
      const beats = piece.measures[from + m]?.beats ?? [];
      let beat = 0;

      return line
        .split(" ")
        .map((token) => {
          if (token === "@-") {
            return "@N.C.";
          }
          if (NOT_BEAT.test(token)) {
            return token;
          }
          return beats[beat++]?.slash ? "/" : token;
        })
        .join(" ");
    })
    .join("\n");
};

/** What a new piece starts with; all optional. */
export interface NewPiece {
  readonly id?: string;
  readonly title?: string;
  readonly tuning?: ReadonlyArray<Pitch>;
  readonly meter?: Meter;
  readonly tempo?: number;
}

const decodePiece = Schema.decodeUnknownResult(Piece);

/** A piece of these measures, with fresh ids, checked whole. */
const pieceOf = (
  contents: ReadonlyArray<MeasureContent>,
  options: NewPiece,
): Result.Result<Piece, TextError> =>
  Result.mapError(
    decodePiece({
      id: options.id ?? crypto.randomUUID(),
      title: options.title ?? "Untitled",
      tuning: options.tuning ?? STANDARD,
      meter: options.meter ?? { beats: 4, unit: 4 },
      tempo: options.tempo ?? 100,
      measures: contents.map((content) => ({ id: newMeasureId(), ...content })),
    }),
    (error) => new TextError({ message: error.message }),
  );

/** A new piece from tab text, such as an imported .txt. Note values carry across barlines, as older text has them. */
export const pieceFromText = (
  text: string,
  options: NewPiece = {},
): Result.Result<Piece, TextError> =>
  Result.flatMap(readText(text, options.tuning ?? STANDARD, { carry: true }), (contents) =>
    pieceOf(contents, options),
  );

/**
 * A new piece from a lead sheet (`key: C`, `| Dm7 G7 | Cmaj7 | % |`, 4/4, as @svjeez/tab's `leadsheet` reads):
 * each bar is rhythm slashes under its chords.
 */
export const pieceFromChanges = (
  text: string,
  options: NewPiece = {},
): Result.Result<Piece, TextError> =>
  Result.flatMap(
    Result.flatMap(
      reading(() => leadsheet(text)),
      (sheet) => readText(sheet.measures.join("\n"), options.tuning ?? STANDARD),
    ),
    (contents) =>
      pieceOf(
        contents.map((content) => ({
          ...content,
          beats: content.beats.map((beat) => ({ ...beat, slash: true })),
        })),
        { ...options, meter: { beats: 4, unit: 4 } },
      ),
  );
