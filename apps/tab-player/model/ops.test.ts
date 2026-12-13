import { describe, expect, test } from "bun:test";
import { Result } from "effect";
import { apply, applyAll, invert, rebase, replacing, transform } from "./ops.ts";
import type { Op } from "./ops.ts";
import { lengthOfMeasure, MeasureId, newMeasureId, offset } from "./piece.ts";
import type { Beat, Measure, Piece } from "./piece.ts";
import { pieceFromText } from "./text.ts";
import { ok } from "./testing.ts";

const BASE = `@C q 0/2 1/2 3/2 1/2 | q 2/3 0/3 2/3 r | @Am h 0/1+1/2 h r | @key:F q 1/1 3/1 h 5/1 |
@G7 e 3/6 2/5 0/4 3/1 q 1/2 r | w 3/5+2/4+0/3+1/2 |`;

/** A seeded generator, so the property runs are the same every time. */
const random = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;

  return seed / 2_147_483_648;
};

const CHORDS = ["C", "Am7", "Bb", "F#m7b5", "G/B", "N.C.", null] as const;

/** A random op the piece can take. */
const opFor = (piece: Piece, next: () => number): Op => {
  const pick = <A>(items: readonly [A, ...ReadonlyArray<A>]): A =>
    items[Math.floor(next() * items.length)] ?? items[0];
  const measure = piece.measures[Math.floor(next() * piece.measures.length)];

  if (!measure) {
    throw new Error("a piece has measures");
  }
  const beats = (): ReadonlyArray<Beat> =>
    Array.from({ length: 1 + Math.floor(next() * 4) }, () => ({
      duration: { value: pick([4, 8] as const), dots: 0 },
      notes: next() < 0.2 ? [] : [{ pitch: 52 + Math.floor(next() * 20) }],
    }));
  const fresh = (): Measure => ({ id: newMeasureId(), beats: beats(), harmony: [], keys: [] });
  const length = lengthOfMeasure(measure);
  const at = next() < 0.5 ? offset(0) : offset(Math.floor(next() * length.n), length.d);

  switch (pick(["insert", "replace", "delete", "harmony", "key", "props"])) {
    case "insert":
      return {
        _tag: "InsertMeasures",
        after: next() < 0.2 ? null : measure.id,
        measures: [fresh(), fresh()],
      };
    case "replace":
      return {
        _tag: "ReplaceBeats",
        measure: measure.id,
        beats: beats(),
        ...(next() < 0.3 && { width: 1.5 }),
      };
    case "delete":
      return piece.measures.length > 2
        ? {
            _tag: "DeleteMeasures",
            ids: [
              ...new Set([
                measure.id,
                ...piece.measures.filter(() => next() < 0.3).map((m) => m.id),
              ]),
            ].slice(0, piece.measures.length - 1),
          }
        : { _tag: "SetProps", tempo: 90 };
    case "harmony":
      return { _tag: "SetHarmony", measure: measure.id, at, chord: pick(CHORDS) };
    case "key":
      return { _tag: "SetKey", measure: measure.id, at, key: pick(["F", "Bb", "F#m", null]) };
    default:
      return { _tag: "SetProps", title: "Etude", tuning: [64, 59, 55, 50, 45, 38], tempo: 140 };
  }
};

describe("ops", () => {
  test("every op, applied then inverted, gives back the piece", () => {
    const next = random(7);
    let piece = ok(pieceFromText(BASE));

    for (let run = 0; run < 400; run++) {
      const op = opFor(piece, next);
      const after = ok(apply(piece, op));

      expect(ok(applyAll(after, invert(piece, op)))).toEqual(piece);
      piece = after;
    }
  });

  test("ops on measures the piece doesn't have are refused with a reason", () => {
    const piece = ok(pieceFromText(BASE));
    const ghost = MeasureId.make("gone");
    const refused = apply(piece, { _tag: "SetHarmony", measure: ghost, at: offset(0), chord: "C" });

    expect(Result.isFailure(refused) && refused.failure.message).toContain("no measure gone");
    expect(
      Result.isFailure(
        apply(piece, { _tag: "DeleteMeasures", ids: piece.measures.map((m) => m.id) }),
      ),
    ).toBe(true);
    expect(
      Result.isFailure(
        apply(piece, {
          _tag: "SetHarmony",
          measure: piece.measures[0]!.id,
          at: offset(1),
          chord: "C",
        }),
      ),
    ).toBe(true);
  });

  describe("transform", () => {
    const piece = ok(pieceFromText(BASE));
    const [m1, m2, m3] = piece.measures.map((m) => m.id);
    const rest: ReadonlyArray<Beat> = [{ duration: { value: 1, dots: 0 }, notes: [] }];
    const lick: ReadonlyArray<Beat> = [{ duration: { value: 1, dots: 0 }, notes: [{ pitch: 60 }] }];

    test("edits of one measure: the later wins", () => {
      const mine: Op = { _tag: "ReplaceBeats", measure: m1!, beats: rest };
      const theirs: Op = { _tag: "ReplaceBeats", measure: m1!, beats: lick };
      const after = ok(applyAll(piece, [theirs, ...rebase([mine], [theirs])]));

      expect(after.measures[0]?.beats).toEqual(rest);
    });

    test("edits of different measures both land", () => {
      const mine: Op = { _tag: "ReplaceBeats", measure: m1!, beats: rest };
      const theirs: Op = { _tag: "ReplaceBeats", measure: m2!, beats: lick };
      const after = ok(applyAll(piece, [theirs, ...rebase([mine], [theirs])]));

      expect([after.measures[0]?.beats, after.measures[1]?.beats]).toEqual([rest, lick]);
    });

    test("an edit of a measure deleted first is dropped, and so is an insert after it", () => {
      const deleted: Op = { _tag: "DeleteMeasures", ids: [m2!] };

      expect(
        transform({ _tag: "ReplaceBeats", measure: m2!, beats: rest }, deleted),
      ).toBeUndefined();
      expect(
        transform({ _tag: "SetHarmony", measure: m2!, at: offset(0), chord: "C" }, deleted),
      ).toBeUndefined();
      expect(
        transform(
          {
            _tag: "InsertMeasures",
            after: m2!,
            measures: [{ id: newMeasureId(), beats: rest, harmony: [], keys: [] }],
          },
          deleted,
        ),
      ).toBeUndefined();
      expect(transform({ _tag: "DeleteMeasures", ids: [m2!, m3!] }, deleted)).toEqual({
        _tag: "DeleteMeasures",
        ids: [m3!],
      });
      expect(transform({ _tag: "SetProps", tempo: 80 }, deleted)).toEqual({
        _tag: "SetProps",
        tempo: 80,
      });
    });

    test("ops on the measures of a dropped insert go with it", () => {
      const inserted = { id: newMeasureId(), beats: rest, harmony: [], keys: [] };
      const pending: ReadonlyArray<Op> = [
        { _tag: "InsertMeasures", after: m2!, measures: [inserted] },
        { _tag: "ReplaceBeats", measure: inserted.id, beats: lick },
        { _tag: "ReplaceBeats", measure: m1!, beats: lick },
      ];

      expect(rebase(pending, [{ _tag: "DeleteMeasures", ids: [m2!] }])).toEqual([pending[2]!]);
    });
  });

  test("replacing more measures than it brings deletes the rest; fewer inserts new ones after", () => {
    const piece = ok(pieceFromText(BASE));
    const ids = piece.measures.slice(1, 3).map((m) => m.id);
    const one = [
      { beats: [{ duration: { value: 1 as const, dots: 0 }, notes: [] }], harmony: [], keys: [] },
    ];
    const shorter = ok(applyAll(piece, ok(replacing(piece, ids, one))));

    expect(shorter.measures.map((m) => m.id)).toEqual(
      piece.measures.filter((m) => m.id !== ids[1]).map((m) => m.id),
    );
    const longer = ok(applyAll(piece, ok(replacing(piece, ids, [...one, ...one, ...one]))));

    expect(longer.measures).toHaveLength(piece.measures.length + 1);
    expect(longer.measures[3]?.beats).toEqual(one[0]?.beats);
  });
});
