/**
 * The edits a piece takes, addressed by measure id. The server orders them; `apply`, `invert` and `transform`
 * are the same pure functions on the server and on every page.
 */
import { Data, Result, Schema } from "effect";
import { unplayable } from "./fret.ts";
import {
  Beat,
  ChordSymbol,
  compareOffsets,
  harmonyAt,
  KeyName,
  lengthOfMeasure,
  Measure,
  MeasureId,
  Meter,
  newMeasureId,
  Offset,
  Pitch,
  ZERO,
} from "./piece.ts";
import type { MeasureContent, Piece } from "./piece.ts";

/** Inserts measures after the measure `after`, or at the start for `null`. */
export const InsertMeasures = Schema.TaggedStruct("InsertMeasures", {
  after: Schema.NullOr(MeasureId),
  measures: Schema.Array(Measure).check(Schema.isMinLength(1)),
});

/** Sets a measure's beats, and its width: none means its natural width. Its marks stay. */
export const ReplaceBeats = Schema.TaggedStruct("ReplaceBeats", {
  measure: MeasureId,
  beats: Schema.Array(Beat).check(Schema.isMinLength(1)),
  width: Schema.optionalKey(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(1))),
});

export const DeleteMeasures = Schema.TaggedStruct("DeleteMeasures", {
  ids: Schema.Array(MeasureId).check(Schema.isMinLength(1)),
});

/** Sets the chord mark at `at` in a measure; `null` removes it, "N.C." marks no chord from there. */
export const SetHarmony = Schema.TaggedStruct("SetHarmony", {
  measure: MeasureId,
  at: Offset,
  chord: Schema.NullOr(ChordSymbol),
});

/** Sets the key mark at `at` in a measure; `null` removes it. */
export const SetKey = Schema.TaggedStruct("SetKey", {
  measure: MeasureId,
  at: Offset,
  key: Schema.NullOr(KeyName),
});

/** Changes the piece's own properties; those left out stay. Retuning keeps every pitch, so the frets move. */
export const SetProps = Schema.TaggedStruct("SetProps", {
  title: Schema.optionalKey(Schema.String),
  tuning: Schema.optionalKey(Schema.Array(Pitch).check(Schema.isMinLength(1))),
  meter: Schema.optionalKey(Meter),
  tempo: Schema.optionalKey(Schema.Finite.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))),
});

export const Op = Schema.Union([
  InsertMeasures,
  ReplaceBeats,
  DeleteMeasures,
  SetHarmony,
  SetKey,
  SetProps,
]);
export type Op = typeof Op.Type;

/** An op the piece can't take, and why, for the user or the agent. */
export class OpRejected extends Data.TaggedError("OpRejected")<{ readonly message: string }> {}

const decodeOp = Schema.decodeUnknownResult(Op);

/** Sets or removes the mark at `at`, keeping marks in order. */
const withMark = <M extends { readonly at: Offset }>(
  marks: ReadonlyArray<M>,
  at: Offset,
  mark: M | undefined,
): ReadonlyArray<M> =>
  [...marks.filter((m) => compareOffsets(m.at, at) !== 0), ...(mark ? [mark] : [])].toSorted(
    (a, b) => compareOffsets(a.at, b.at),
  );

/**
 * Applies an op, or says why it can't: a measure id the piece doesn't have, a new id it already has, beats the tuning
 * can't play, a mark past its measure's beats, or a delete that would leave no measures.
 */
export const apply = (piece: Piece, op: Op): Result.Result<Piece, OpRejected> => {
  const fail = (message: string) => Result.fail(new OpRejected({ message }));
  const decoded = decodeOp(op);

  if (Result.isFailure(decoded)) {
    return fail(decoded.failure.message);
  }
  const has = (id: MeasureId) => piece.measures.some((m) => m.id === id);
  const missing = (id: MeasureId) => fail(`no measure ${id} in this piece (deleted?)`);
  const update = (id: MeasureId, change: (m: Measure) => Measure) =>
    Result.succeed({
      ...piece,
      measures: piece.measures.map((m) => (m.id === id ? change(m) : m)),
    });

  switch (op._tag) {
    case "InsertMeasures": {
      if (op.after !== null && !has(op.after)) {
        return missing(op.after);
      }
      const ids = new Set(op.measures.map((m) => m.id));

      if (ids.size < op.measures.length || piece.measures.some((m) => ids.has(m.id))) {
        return fail("an inserted measure reuses an id");
      }
      const problems = op.measures.flatMap((m, i) =>
        unplayable(m.beats, piece.tuning, ` of new measure ${i + 1}`),
      );

      if (problems.length > 0) {
        return fail(problems.join("\n"));
      }
      const at = op.after === null ? 0 : piece.measures.findIndex((m) => m.id === op.after) + 1;

      return Result.succeed({
        ...piece,
        measures: [...piece.measures.slice(0, at), ...op.measures, ...piece.measures.slice(at)],
      });
    }
    case "ReplaceBeats": {
      if (!has(op.measure)) {
        return missing(op.measure);
      }
      const problems = unplayable(op.beats, piece.tuning);

      return problems.length > 0
        ? fail(problems.join("\n"))
        : update(op.measure, ({ width: _, ...m }) => ({
            ...m,
            beats: op.beats,
            ...(op.width !== undefined && { width: op.width }),
          }));
    }
    case "DeleteMeasures": {
      const gone = new Set(op.ids);
      const unknown = op.ids.find((id) => !has(id));

      if (unknown !== undefined) {
        return missing(unknown);
      }
      const measures = piece.measures.filter((m) => !gone.has(m.id));

      return measures.length === 0
        ? fail("a piece keeps at least one measure")
        : Result.succeed({ ...piece, measures });
    }
    case "SetHarmony":
    case "SetKey": {
      const measure = piece.measures.find((m) => m.id === op.measure);

      if (!measure) {
        return missing(op.measure);
      }
      const setting = op._tag === "SetHarmony" ? op.chord !== null : op.key !== null;

      if (setting && compareOffsets(op.at, lengthOfMeasure(measure)) >= 0) {
        return fail(
          `a mark at ${op.at.n}/${op.at.d} is past the beats of m. ${piece.measures.indexOf(measure) + 1}`,
        );
      }
      return update(op.measure, (m) =>
        op._tag === "SetHarmony"
          ? {
              ...m,
              harmony: withMark(
                m.harmony,
                op.at,
                op.chord === null ? undefined : { at: op.at, chord: op.chord },
              ),
            }
          : {
              ...m,
              keys: withMark(
                m.keys,
                op.at,
                op.key === null ? undefined : { at: op.at, key: op.key },
              ),
            },
      );
    }
    case "SetProps":
      return Result.succeed({
        ...piece,
        ...(op.title !== undefined && { title: op.title }),
        ...(op.tuning !== undefined && { tuning: op.tuning }),
        ...(op.meter !== undefined && { meter: op.meter }),
        ...(op.tempo !== undefined && { tempo: op.tempo }),
      });
  }
};

/** Applies ops in order, stopping at the first the piece can't take. */
export const applyAll = (piece: Piece, ops: ReadonlyArray<Op>): Result.Result<Piece, OpRejected> =>
  ops.reduce<Result.Result<Piece, OpRejected>>(
    (result, op) => Result.flatMap(result, (p) => apply(p, op)),
    Result.succeed(piece),
  );

/**
 * The ops that undo `op`, worked out on the piece before it: a delete for an insert, the old beats, marks or
 * properties back, and a delete undone by one insert per run of deleted measures. Nothing for an op the piece can't take.
 */
export const invert = (piece: Piece, op: Op): ReadonlyArray<Op> => {
  switch (op._tag) {
    case "InsertMeasures":
      return [{ _tag: "DeleteMeasures", ids: op.measures.map((m) => m.id) }];
    case "ReplaceBeats": {
      const old = piece.measures.find((m) => m.id === op.measure);

      return old
        ? [
            {
              _tag: "ReplaceBeats",
              measure: op.measure,
              beats: old.beats,
              ...(old.width !== undefined && { width: old.width }),
            },
          ]
        : [];
    }
    case "DeleteMeasures": {
      const gone = new Set(op.ids);
      const runs: Array<{
        _tag: "InsertMeasures";
        after: MeasureId | null;
        measures: Array<Measure>;
      }> = [];

      for (const [i, measure] of piece.measures.entries()) {
        const last = runs.at(-1);
        const before = piece.measures[i - 1];

        if (!gone.has(measure.id)) {
          continue;
        }
        if (last && before && gone.has(before.id)) {
          last.measures.push(measure);
        } else {
          runs.push({ _tag: "InsertMeasures", after: before?.id ?? null, measures: [measure] });
        }
      }
      return runs;
    }
    case "SetHarmony":
    case "SetKey": {
      const measure = piece.measures.find((m) => m.id === op.measure);
      const same = (mark: { readonly at: Offset }) => compareOffsets(mark.at, op.at) === 0;

      if (!measure) {
        return [];
      }
      return op._tag === "SetHarmony"
        ? [{ ...op, chord: measure.harmony.find(same)?.chord ?? null }]
        : [{ ...op, key: measure.keys.find(same)?.key ?? null }];
    }
    case "SetProps":
      return [
        {
          _tag: "SetProps",
          ...(op.title !== undefined && { title: piece.title }),
          ...(op.tuning !== undefined && { tuning: piece.tuning }),
          ...(op.meter !== undefined && { meter: piece.meter }),
          ...(op.tempo !== undefined && { tempo: piece.tempo }),
        },
      ];
  }
};

/**
 * Rewrites `op`, made without knowing of `against`, to apply after it. Ops point at measures by id, so this is
 * mostly nothing: when both touch one measure or property the later wins. Only a delete changes others: an op on a
 * deleted measure, or an insert after one, is dropped (`undefined`), and a delete forgets the ids already gone.
 */
export const transform = (op: Op, against: Op): Op | undefined => {
  if (against._tag !== "DeleteMeasures") {
    return op;
  }
  const gone = new Set(against.ids);

  switch (op._tag) {
    case "InsertMeasures":
      return op.after !== null && gone.has(op.after) ? undefined : op;
    case "ReplaceBeats":
    case "SetHarmony":
    case "SetKey":
      return gone.has(op.measure) ? undefined : op;
    case "DeleteMeasures": {
      const ids = op.ids.filter((id) => !gone.has(id));

      return ids.length === 0 ? undefined : { ...op, ids };
    }
    case "SetProps":
      return op;
  }
};

/**
 * Rebases a run of ops, made one after another, over ops ordered before them. A dropped insert takes the ops on its
 * measures with it, since those measures will never exist.
 */
export const rebase = (ops: ReadonlyArray<Op>, against: ReadonlyArray<Op>): ReadonlyArray<Op> => {
  const lost: Array<MeasureId> = [];

  return ops.flatMap((op) => {
    const moved = [
      ...against,
      ...(lost.length > 0 ? [{ _tag: "DeleteMeasures" as const, ids: lost }] : []),
    ].reduce<Op | undefined>(
      (current, a) => (current === undefined ? undefined : transform(current, a)),
      op,
    );

    if (moved === undefined && op._tag === "InsertMeasures") {
      lost.push(...op.measures.map((m) => m.id));
    }
    return moved === undefined ? [] : [moved];
  });
};

const atZero = (mark: { readonly at: Offset }) => compareOffsets(mark.at, ZERO) === 0;

/** Where two lists of marks differ: each offset whose value changed, with the new value or `null` where it went. */
const changedMarks = <M extends { readonly at: Offset }>(
  was: ReadonlyArray<M>,
  now: ReadonlyArray<M>,
  valueOf: (mark: M) => string,
): ReadonlyArray<{ readonly at: Offset; readonly value: string | null }> =>
  [...was, ...now]
    .filter(
      (mark, i, all) => all.findIndex((other) => compareOffsets(other.at, mark.at) === 0) === i,
    )
    .flatMap(({ at }) => {
      const before = was.find((m) => compareOffsets(m.at, at) === 0);
      const after = now.find((m) => compareOffsets(m.at, at) === 0);
      const value = after === undefined ? null : valueOf(after);

      return value === (before === undefined ? null : valueOf(before)) ? [] : [{ at, value }];
    });

/**
 * The ops that replace the measures `ids` (in order, next to each other) with `contents`: each measure kept by id
 * gets the new beats and marks, extra old measures are deleted and extra new ones inserted after the last kept. A first
 * chord or key mark at 0 that only restates the harmony in effect before is dropped, and the harmony after the
 * replaced measures stays as it was: the next measure gets a mark at its start when it would change.
 */
export const replacing = (
  piece: Piece,
  ids: ReadonlyArray<MeasureId>,
  contents: ReadonlyArray<MeasureContent>,
): Result.Result<ReadonlyArray<Op>, OpRejected> => {
  const start = piece.measures.findIndex((m) => m.id === ids[0]);
  const old = piece.measures.slice(start, start + ids.length);

  if (start === -1 || old.some((m, i) => m.id !== ids[i])) {
    return Result.fail(
      new OpRejected({ message: "the measures replaced are not in the piece, one after another" }),
    );
  }
  const previous = piece.measures[start - 1];
  const before = previous ? harmonyAt(piece, { measure: previous.id, at: "end" }) : undefined;
  const kept = Math.min(old.length, contents.length);
  const ops: Array<Op> = [];

  for (let i = 0; i < kept; i++) {
    const measure = old[i];
    const content = contents[i];

    if (!measure || !content) {
      continue;
    }
    if (
      JSON.stringify([measure.beats, measure.width]) !==
      JSON.stringify([content.beats, content.width])
    ) {
      ops.push({
        _tag: "ReplaceBeats",
        measure: measure.id,
        beats: content.beats,
        ...(content.width !== undefined && { width: content.width }),
      });
    }
    // A text edit opens with the harmony in effect, as a mark at 0: only keep it where it says something new.
    const restated = <M extends { readonly at: Offset }>(
      marks: ReadonlyArray<M>,
      had: ReadonlyArray<M>,
      same: (m: M) => boolean,
    ) => (i === 0 && !had.some(atZero) ? marks.filter((m) => !(atZero(m) && same(m))) : marks);
    const harmony = restated(
      content.harmony,
      measure.harmony,
      (m) => m.chord === (before?.chord ?? "N.C."),
    );
    const keys = restated(content.keys, measure.keys, (m) => m.key === before?.key);

    for (const { at, value } of changedMarks(measure.harmony, harmony, (m) => m.chord)) {
      ops.push({ _tag: "SetHarmony", measure: measure.id, at, chord: value });
    }
    for (const { at, value } of changedMarks(measure.keys, keys, (m) => m.key)) {
      ops.push({ _tag: "SetKey", measure: measure.id, at, key: value });
    }
  }
  if (old.length > kept) {
    ops.push({ _tag: "DeleteMeasures", ids: old.slice(kept).map((m) => m.id) });
  }
  if (contents.length > kept) {
    ops.push({
      _tag: "InsertMeasures",
      after: old[kept - 1]?.id ?? previous?.id ?? null,
      measures: contents.slice(kept).map((content) => ({ id: newMeasureId(), ...content })),
    });
  }
  const next = piece.measures[start + old.length];

  return Result.map(applyAll(piece, ops), (after) => {
    if (!next) {
      return ops;
    }
    const was = harmonyAt(piece, { measure: next.id, at: ZERO });
    const now = harmonyAt(after, { measure: next.id, at: ZERO });
    const keep: Array<Op> = [];

    if (was && now && was.chord !== now.chord && !next.harmony.some(atZero)) {
      keep.push({ _tag: "SetHarmony", measure: next.id, at: ZERO, chord: was.chord ?? "N.C." });
    }
    if (was?.key !== undefined && was.key !== now?.key && !next.keys.some(atZero)) {
      keep.push({ _tag: "SetKey", measure: next.id, at: ZERO, key: was.key });
    }
    return [...ops, ...keep];
  });
};
