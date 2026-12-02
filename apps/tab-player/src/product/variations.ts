import { format, parse, select } from "@svjeez/tab";
import { Effect, Option, Result, Schema } from "effect";
import { rangeOfMeasures, replaceSelection } from "../doc/edits.ts";
import type { Edit } from "../doc/edits.ts";
import { EditRefused, fromTab } from "../doc/errors.ts";
import type { EditError } from "../doc/errors.ts";
import { LibraryStore } from "./store.ts";

/**
 * Alternative versions of a stretch of a score, kept to audition against each other. A set is the measures
 * `range` (first and last, counted from 1, as the tools count) with the versions of those measures as tab text.
 * The sets of a score are kept on this device with the library (`LibraryStore`), and travel in its backup.
 */

export const Measures = Schema.Tuple([Schema.Int, Schema.Int]);

export const Variation = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  /** The measures as tab text, opening with the chord and key in effect, as a selection's text does. */
  text: Schema.String,
  source: Schema.Literals(["you", "agent"]),
  created: Schema.Finite,
});
export type Variation = typeof Variation.Type;

export const VariationSet = Schema.Struct({
  id: Schema.String,
  range: Measures,
  variations: Schema.Array(Variation),
});
export type VariationSet = typeof VariationSet.Type;

export const VariationSets = Schema.Array(VariationSet);

/** What the page holds of them: the sets of the open score, the panel, and what is being auditioned. */
export const VariationsState = Schema.Struct({
  /** False until the device's copy was read, so that nothing is saved over it before. */
  loaded: Schema.Boolean,
  sets: VariationSets,
  /** The measures the panel is open for. */
  open: Schema.NullOr(Measures),
  /** The variation shown in place of those measures; null shows the score as it is. */
  audition: Schema.NullOr(Schema.String),
  renaming: Schema.NullOr(Schema.Struct({ id: Schema.String, text: Schema.String })),
});
export type VariationsState = typeof VariationsState.Type;

export const initialVariations: VariationsState = {
  loaded: false,
  sets: [],
  open: null,
  audition: null,
  renaming: null,
};

/** What the variations panel can be asked. */
export const VariationAction = Schema.Union([
  Schema.TaggedStruct("Open", {}),
  Schema.TaggedStruct("Close", {}),
  Schema.TaggedStruct("Keep", {}),
  /** Shows a variation in place of the measures; null shows the score as it is. */
  Schema.TaggedStruct("Audition", { id: Schema.NullOr(Schema.String) }),
  /** Steps through the score as it is and the variations, wrapping. */
  Schema.TaggedStruct("Cycle", { by: Schema.Int }),
  Schema.TaggedStruct("Use", { id: Schema.String }),
  Schema.TaggedStruct("Delete", { id: Schema.String }),
  Schema.TaggedStruct("StartRename", { id: Schema.String }),
  Schema.TaggedStruct("TypeRename", { text: Schema.String }),
  Schema.TaggedStruct("CommitRename", {}),
  Schema.TaggedStruct("CancelRename", {}),
]);
export type VariationAction = typeof VariationAction.Type;

const key = (scoreId: string) => `variations:${scoreId}` as const;

const Stored = Schema.fromJsonString(VariationSets);

/** A score's sets as this device keeps them; none where nothing is kept. */
export const readVariations = (scoreId: string) =>
  Effect.gen(function* () {
    const json = yield* (yield* LibraryStore).read(key(scoreId));

    return json === undefined
      ? []
      : Option.getOrElse(Schema.decodeOption(Stored)(json), (): ReadonlyArray<VariationSet> => []);
  });

export const writeVariations = (scoreId: string, sets: ReadonlyArray<VariationSet>) =>
  Effect.gen(function* () {
    yield* (yield* LibraryStore).write(key(scoreId), JSON.stringify(sets));
  });

/** The set for exactly these measures. */
export const setAt = (sets: ReadonlyArray<VariationSet>, range: readonly [number, number]) =>
  sets.find((set) => set.range[0] === range[0] && set.range[1] === range[1]);

/** The measures of `score` as tab text, to keep as a variation. */
export const textOfMeasures = (score: string, [a, b]: readonly [number, number]) =>
  fromTab(() => parse(score)).pipe(
    Result.flatMap((parsed) =>
      rangeOfMeasures(parsed, a, b).pipe(
        Result.flatMap((range) => fromTab(() => format(select(parsed, range)))),
      ),
    ),
  );

/**
 * `score` with the measures replaced by tab text: the new score, and the beats the text took. The text must be as many
 * measures as it replaces: text of another length would put every beat in the first.
 */
export const withMeasures = (
  score: string,
  [a, b]: readonly [number, number],
  text: string,
): Result.Result<Edit, EditError> =>
  fromTab(() => parse(score)).pipe(
    Result.flatMap((parsed) => rangeOfMeasures(parsed, a, b)),
    Result.flatMap((range): Result.Result<Edit, EditError> =>
      fromTab(() => parse(text).measures.length).pipe(
        Result.flatMap((count): Result.Result<Edit, EditError> =>
          count === b - a + 1
            ? replaceSelection(score, range, text)
            : Result.fail(
                new EditRefused({
                  message: `The text has ${count} measures, but measures ${a} to ${b} are ${b - a + 1}: a variation keeps the number of measures.`,
                }),
              ),
        ),
      ),
    ),
  );

/** A label for the next variation of a set that holds `count`: A, B, C, ... */
export const nextLabel = (count: number) =>
  count < 26 ? String.fromCharCode(65 + count) : `V${count + 1}`;

/** What to add to a set: `label` defaults to the next letter. */
export interface Proposed {
  readonly label?: string | undefined;
  readonly text: string;
}

/** The sets with `items` added to the one for `range`, which is made if there is none. `id` makes the ids. */
export const added = (
  sets: ReadonlyArray<VariationSet>,
  range: readonly [number, number],
  items: ReadonlyArray<Proposed>,
  source: Variation["source"],
  now: number,
  id: () => string,
): ReadonlyArray<VariationSet> => {
  const set = setAt(sets, range) ?? {
    id: id(),
    range: [range[0], range[1]] as const,
    variations: [],
  };
  let count = set.variations.length;
  const variations = [
    ...set.variations,
    ...items.map(({ label, text }): Variation => ({
      id: id(),
      label: label?.trim() || nextLabel(count++),
      text,
      source,
      created: now,
    })),
  ];
  const next = { ...set, variations };

  return sets.some((each) => each.id === set.id)
    ? sets.map((each) => (each.id === set.id ? next : each))
    : [...sets, next];
};

/** The sets with one variation changed by `patch`. */
export const changedVariation = (
  sets: ReadonlyArray<VariationSet>,
  id: string,
  patch: Partial<Variation>,
) =>
  sets.map((set) => ({
    ...set,
    variations: set.variations.map((each) => (each.id === id ? { ...each, ...patch } : each)),
  }));

/** The sets without a variation; a set with none left goes too. */
export const removed = (sets: ReadonlyArray<VariationSet>, id: string) =>
  sets.flatMap((set) => {
    const variations = set.variations.filter((each) => each.id !== id);

    return variations.length > 0 ? [{ ...set, variations }] : [];
  });

/**
 * What `[` and `]` step through: the score as it is (null), then the variations in order, round and round. From an
 * id the set no longer has, the score.
 */
export const cycled = (set: VariationSet, current: string | null, by: number) => {
  const ring = [null, ...set.variations.map((each) => each.id)];
  const at = Math.max(0, ring.indexOf(current));

  return ring[(((at + by) % ring.length) + ring.length) % ring.length] ?? null;
};
