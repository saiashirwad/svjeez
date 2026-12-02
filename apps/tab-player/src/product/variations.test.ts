import { describe, expect, test } from "bun:test";
import { Effect, Layer, Result } from "effect";
import { ReplicaStore } from "tab-sync/replica";
import { PracticeStore } from "../practice/store.ts";
import { initialModel } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { auditioned, propose, vary } from "../app/vary.ts";
import { exportBackup, importFile, makeScore, BLANK } from "./local.ts";
import { LibraryStore } from "./store.ts";
import {
  added,
  cycled,
  readVariations,
  removed,
  setAt,
  textOfMeasures,
  withMeasures,
  writeVariations,
} from "./variations.ts";

const SCORE = "q 1/6 2/6 3/6 4/6 |\nq 5/6 6/6 7/6 8/6 |\nq 9/6 10/6 11/6 12/6 |\n";
const LICK = "q 0/6 0/5 0/4 0/3 |";

const ids = () => {
  let n = 0;

  return () => `id${++n}`;
};

const model = (patch: Partial<TabPlayerModel> = {}): TabPlayerModel => ({
  ...initialModel(),
  doc: { score: SCORE, selected: { from: 4, to: 7 }, layers: [] },
  ...patch,
});

const unwrap = <A, E extends Error>(result: Result.Result<A, E>) => {
  if (Result.isFailure(result)) {
    throw result.failure;
  }

  return result.success;
};

/** Why a result failed. */
const reason = <A>(result: Result.Result<A, Error>) =>
  Result.isFailure(result) ? result.failure.message : "";

describe("sets", () => {
  test("a variation joins the set of its measures, labelled in order", () => {
    const id = ids();
    const a = added([], [2, 2], [{ text: "x" }, { text: "y", label: "Bright" }], "you", 5, id);
    const b = added(a, [2, 2], [{ text: "z" }], "agent", 6, id);

    expect(b).toHaveLength(1);
    expect(setAt(b, [2, 2])?.variations.map((each) => each.label)).toEqual(["A", "Bright", "C"]);
    expect(setAt(b, [2, 2])?.variations.map((each) => each.source)).toEqual([
      "you",
      "you",
      "agent",
    ]);
    expect(setAt(b, [1, 2])).toBeUndefined();
  });

  test("removing the last variation takes the set with it", () => {
    const id = ids();
    const sets = added([], [1, 1], [{ text: "x" }], "you", 0, id);
    const only = sets[0]?.variations[0]?.id ?? "";

    expect(removed(sets, only)).toEqual([]);
  });

  test("cycling goes through the score then the variations, and wraps", () => {
    const [set] = added([], [1, 1], [{ text: "x" }, { text: "y" }], "you", 0, ids());
    const [x = "", y = ""] = set?.variations.map((each) => each.id) ?? [];

    if (!set) {
      throw new Error("no set");
    }

    expect(cycled(set, null, 1)).toBe(x);
    expect(cycled(set, x, 1)).toBe(y);
    expect(cycled(set, y, 1)).toBeNull();
    expect(cycled(set, null, -1)).toBe(y);
    expect(cycled(set, "gone", 1)).toBe(x);
  });
});

describe("measures", () => {
  test("measures read as text and take a replacement", () => {
    expect(unwrap(textOfMeasures(SCORE, [2, 2]))).toContain("5/6");
    const edit = unwrap(withMeasures(SCORE, [2, 2], LICK));

    expect(unwrap(textOfMeasures(edit.score, [2, 2]))).toContain("0/5");
    expect(unwrap(textOfMeasures(edit.score, [1, 1]))).toContain("1/6");
    expect(unwrap(textOfMeasures(edit.score, [3, 3]))).toContain("9/6");
    expect(Result.isFailure(withMeasures(SCORE, [4, 4], LICK))).toBe(true);
    expect(Result.isFailure(withMeasures(SCORE, [2, 2], "q 1/ |"))).toBe(true);
  });
});

const opened = () => unwrap(vary(model(), { _tag: "Open" }));

describe("the panel", () => {
  test("opening needs a selection and binds the panel to its measures", () => {
    expect(
      Result.isFailure(
        vary(model({ doc: { score: SCORE, selected: null, layers: [] } }), { _tag: "Open" }),
      ),
    ).toBe(true);
    expect(opened().variations.open).toEqual([2, 2]);
  });

  test("keeping the current measures adds a variation, once", () => {
    const kept = unwrap(vary(opened(), { _tag: "Keep" }));

    expect(setAt(kept.variations.sets, [2, 2])?.variations).toHaveLength(1);
    expect(setAt(kept.variations.sets, [2, 2])?.variations[0]?.source).toBe("you");
    expect(Result.isFailure(vary(kept, { _tag: "Keep" }))).toBe(true);
  });

  test("auditioning shows the variation without changing the score or history", () => {
    const proposed = unwrap(propose(opened(), [2, 2], [{ text: LICK, label: "Open" }]));
    const variation = setAt(proposed.variations.sets, [2, 2])?.variations[0];
    const showing = unwrap(vary(proposed, { _tag: "Audition", id: variation?.id ?? null }));

    expect(showing.doc.score).toBe(SCORE);
    expect(showing.history).toEqual(proposed.history);
    expect(auditioned(showing)).toContain("0/5");
    expect(auditioned(showing)).not.toContain("5/6");
    expect(showing.doc.selected).toEqual({ from: 4, to: 7 });
    expect(auditioned(unwrap(vary(showing, { _tag: "Audition", id: null })))).toBeUndefined();
  });

  test("cycling steps through the score and the variations", () => {
    const proposed = unwrap(
      propose(opened(), [2, 2], [{ text: LICK }, { text: "q 9/6 9/5 9/4 9/3 |" }]),
    );
    const one = unwrap(vary(proposed, { _tag: "Cycle", by: 1 }));
    const two = unwrap(vary(one, { _tag: "Cycle", by: 1 }));
    const back = unwrap(vary(two, { _tag: "Cycle", by: 1 }));

    expect(auditioned(one)).toContain("0/5");
    expect(auditioned(two)).toContain("9/5");
    expect(back.variations.audition).toBeNull();
  });

  test("using a variation is one undoable edit of the score", () => {
    const proposed = unwrap(propose(opened(), [2, 2], [{ text: LICK }]));
    const variation = setAt(proposed.variations.sets, [2, 2])?.variations[0]?.id ?? "";
    const used = unwrap(
      vary(unwrap(vary(proposed, { _tag: "Audition", id: variation })), {
        _tag: "Use",
        id: variation,
      }),
    );

    expect(unwrap(textOfMeasures(used.doc.score, [2, 2]))).toContain("0/5");
    expect(used.variations.audition).toBeNull();
    expect(used.history.past).toHaveLength(proposed.history.past.length + 1);
    expect(used.history.past.at(-1)?.score).toBe(SCORE);
  });

  test("text of another number of measures is no variation of them", () => {
    const result = propose(opened(), [2, 2], [{ text: `${LICK}\n${LICK}` }]);

    expect(reason(result)).toContain("keeps the number of measures");
  });

  test("deleting the variation on show goes back to the score", () => {
    const proposed = unwrap(propose(opened(), [2, 2], [{ text: LICK }]));
    const variation = setAt(proposed.variations.sets, [2, 2])?.variations[0]?.id ?? "";
    const gone = unwrap(
      vary(unwrap(vary(proposed, { _tag: "Audition", id: variation })), {
        _tag: "Delete",
        id: variation,
      }),
    );

    expect(gone.variations.audition).toBeNull();
    expect(gone.variations.sets).toEqual([]);
  });

  test("renaming commits a non-empty name", () => {
    const proposed = unwrap(propose(opened(), [2, 2], [{ text: LICK }]));
    const variation = setAt(proposed.variations.sets, [2, 2])?.variations[0]?.id ?? "";
    let next = unwrap(vary(proposed, { _tag: "StartRename", id: variation }));

    next = unwrap(vary(next, { _tag: "TypeRename", text: " Dorian run " }));
    next = unwrap(vary(next, { _tag: "CommitRename" }));
    expect(setAt(next.variations.sets, [2, 2])?.variations[0]?.label).toBe("Dorian run");
    expect(next.variations.renaming).toBeNull();
  });

  test("closing shows the score again", () => {
    const proposed = unwrap(propose(opened(), [2, 2], [{ text: LICK }]));
    const shown = unwrap(vary(proposed, { _tag: "Cycle", by: 1 }));
    const closed = unwrap(vary(shown, { _tag: "Close" }));

    expect(closed.variations.open).toBeNull();
    expect(closed.variations.audition).toBeNull();
    expect(auditioned(closed)).toBeUndefined();
  });
});

describe("an agent's proposal", () => {
  test("is kept as variations without touching the score or history, and opens the panel", () => {
    const start = model({ doc: { score: SCORE, selected: null, layers: [] } });
    const next = unwrap(propose(start, [2, 3], [{ text: `${LICK}\n${LICK}`, label: "A" }]));

    expect(next.doc.score).toBe(SCORE);
    expect(next.history).toEqual(start.history);
    expect(next.variations.open).toEqual([2, 3]);
    expect(next.doc.selected).toEqual({ from: 4, to: 11 });
    expect(setAt(next.variations.sets, [2, 3])?.variations[0]?.source).toBe("agent");
  });

  test("names the variation that does not fit, and adds nothing", () => {
    const result = propose(model(), [2, 2], [{ text: LICK }, { text: "q nope |", label: "Bad" }]);

    expect(Result.isFailure(result)).toBe(true);
    expect(reason(result)).toContain("Variation 2 (Bad)");
    expect(Result.isFailure(propose(model(), [2, 9], [{ text: LICK }]))).toBe(true);
    expect(Result.isFailure(propose(model(), [2, 2], []))).toBe(true);
  });
});

describe("the device's copy", () => {
  const device = Layer.mergeAll(LibraryStore.layer, ReplicaStore.layer, PracticeStore.layer);

  test("a score's sets are kept and read back, apart from other scores", () =>
    Effect.gen(function* () {
      const sets = added([], [1, 2], [{ text: LICK }], "agent", 9, ids());

      yield* writeVariations("a", sets);
      expect(yield* readVariations("a")).toEqual(sets);
      expect(yield* readVariations("b")).toEqual([]);
    }).pipe(Effect.provide(LibraryStore.layer), Effect.runPromise));

  test("they travel in a backup, and a backup without them leaves the device's alone", () =>
    Effect.gen(function* () {
      const id = yield* makeScore("Keeps", BLANK);
      const sets = added([], [1, 1], [{ text: LICK, label: "One" }], "you", 1, ids());

      const bare = yield* exportBackup;

      yield* writeVariations(id, sets);
      const backup = yield* exportBackup;

      yield* writeVariations(id, []);
      yield* importFile("backup.json", backup);
      expect(yield* readVariations(id)).toEqual(sets);

      yield* importFile("backup.json", bare);
      expect(yield* readVariations(id)).toEqual(sets);
    }).pipe(Effect.provide(device), Effect.runPromise));
});
