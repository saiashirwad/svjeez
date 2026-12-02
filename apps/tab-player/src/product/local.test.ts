import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Effect, Layer, Option } from "effect";
import { local as edit, settle } from "tab-sync/client";
import type { Op } from "tab-sync/core";
import { ReplicaStore } from "tab-sync/replica";
import {
  BLANK,
  bootstrapLocal,
  docAt,
  docOf,
  entriesOf,
  exportBackup,
  exportText,
  importFile,
  makeScore,
  newFromChanges,
  readScores,
  record,
  removeScore,
  restoreOps,
} from "./local.ts";
import { PracticeStore } from "../practice/store.ts";
import { LibraryStore, LOG_CAP } from "./store.ts";

const put = (from: number, count: number, ...lines: Array<string>): Op => ({
  _tag: "ReplaceMeasures",
  from,
  count,
  lines,
});

/** Stores of a browser with nothing in it. */
const device = Layer.mergeAll(LibraryStore.layer, ReplicaStore.layer, PracticeStore.layer);

/** The edits `ops` make final on score `id`, as its leader tab would: in the replica, and in the log. */
const make = (id: string, ops: ReadonlyArray<Op>) =>
  Effect.gen(function* () {
    const replicas = yield* ReplicaStore;
    const saved = Option.getOrThrow(yield* replicas.load(id));
    let state = saved.state;

    for (const [n, op] of ops.entries()) {
      state = edit(state, "t", `e${n}`, op, undefined);
    }
    const final = settle(state);

    yield* replicas.save(id, { ...saved, state: final.state });
    yield* record(id, final.settled);

    return final.settled;
  });

const run = <A>(effect: Effect.Effect<A, unknown, LibraryStore | ReplicaStore | PracticeStore>) =>
  Effect.runPromise(Effect.scoped(Effect.provide(effect, device)));

describe("the library on this device", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { search: "" },
    });
    Object.defineProperty(globalThis, "history", {
      configurable: true,
      value: {
        replaceState: (_: unknown, __: string, url: string) => void (location.search = url),
      },
    });
  });
  afterAll(() => {
    Reflect.deleteProperty(globalThis, "location");
    Reflect.deleteProperty(globalThis, "history");
  });

  test("the first visit seeds one Untitled score with the default song, and the address names it", () =>
    run(
      Effect.gen(function* () {
        location.search = "";
        yield* bootstrapLocal;
        const scores = yield* readScores;

        expect(scores.map(({ title }) => title)).toEqual(["Untitled"]);
        expect(location.search).toBe(`?score=${scores[0]?.id}`);
        const now = yield* docOf(scores[0]?.id ?? "");

        expect(Option.map(now, ({ doc }) => doc.measures.length > 1)).toEqual(Option.some(true));
        // A second visit adds nothing.
        yield* bootstrapLocal;
        expect(yield* readScores).toHaveLength(1);
      }),
    ));

  test("an address naming a score that is not in the library gets the one edited last", () =>
    run(
      Effect.gen(function* () {
        const first = yield* makeScore("One", BLANK);
        const second = yield* makeScore("Two", BLANK);

        yield* record(first, []);
        yield* make(second, [put(0, 1, "q 1/6 |")]);
        location.search = "?score=gone";
        yield* bootstrapLocal;
        expect(location.search).toBe(`?score=${second}`);
        location.search = `?score=${first}`;
        yield* bootstrapLocal;
        expect(location.search).toBe(`?score=${first}`);
      }),
    ));

  test("scores are made, listed newest first and removed with their replica and log", () =>
    run(
      Effect.gen(function* () {
        const one = yield* makeScore("One", BLANK);
        const two = yield* makeScore("Two", BLANK);

        expect((yield* readScores).map(({ title }) => title)).toEqual(["Two", "One"]);
        yield* make(two, [put(0, 1, "q 1/6 |")]);
        expect((yield* entriesOf(two)).length).toBe(1);
        yield* removeScore(two);
        expect((yield* readScores).map(({ id }) => id)).toEqual([one]);
        expect(Option.isNone(yield* docOf(two))).toBe(true);
        expect(yield* entriesOf(two)).toEqual([]);
      }),
    ));
});

describe("the history on this device", () => {
  test("lists edits newest first, shows any version and restores it as new ops", () =>
    run(
      Effect.gen(function* () {
        const id = yield* makeScore("Riff", BLANK);

        yield* make(id, [put(0, 1, "q 1/6 |"), put(1, 0, "q 2/6 |")]);
        yield* make(id, [put(2, 0, "q 3/6 |"), put(0, 1)]);
        const entries = yield* entriesOf(id);

        expect(entries.map(({ seq }) => seq)).toEqual([4, 3, 2, 1]);
        expect(entries.map(({ op }) => op._tag === "ReplaceMeasures" && op.removed)).toEqual([
          1, 0, 0, 1,
        ]);
        expect((yield* docOf(id)).pipe(Option.map(({ doc }) => doc.measures))).toEqual(
          Option.some(["q 2/6 |", "q 3/6 |"]),
        );

        const versions = [];

        for (const { seq } of entries) {
          versions.push(Option.map(yield* docAt(id, seq), (doc) => doc.measures));
        }
        expect(versions).toEqual([
          Option.some(["q 2/6 |", "q 3/6 |"]),
          Option.some(["q 1/6 |", "q 2/6 |", "q 3/6 |"]),
          Option.some(["q 1/6 |", "q 2/6 |"]),
          Option.some(["q 1/6 |"]),
        ]);

        // Restoring version 2: ops that turn the doc now into it.
        const restore = yield* restoreOps(id, 2);

        expect(Option.map(restore, ({ base }) => base.measures)).toEqual(
          Option.some(["q 2/6 |", "q 3/6 |"]),
        );
        const settled = yield* make(id, Option.getOrThrow(restore).ops);

        expect(settled.length).toBeGreaterThan(0);
        expect((yield* docOf(id)).pipe(Option.map(({ doc }) => doc.measures))).toEqual(
          Option.some(["q 1/6 |", "q 2/6 |"]),
        );
        // It is ordinary history: the edit before it is still there.
        expect((yield* entriesOf(id))[0]?.seq).toBe(4 + settled.length);
      }),
    ));

  test("keeps the last ${LOG_CAP} edits of a score", () =>
    run(
      Effect.gen(function* () {
        const store = yield* LibraryStore;
        const entries = Array.from({ length: LOG_CAP + 5 }, (_, n) => ({
          seq: n + 1,
          at: n,
          op: put(0, 0),
          undo: [],
        }));

        yield* store.append("capped", entries.slice(0, 1000));
        yield* store.append("capped", entries.slice(1000));
        const kept = yield* store.log("capped");

        expect(kept).toHaveLength(LOG_CAP);
        expect(kept[0]?.seq).toBe(LOG_CAP + 5);
        expect(kept.at(-1)?.seq).toBe(6);
        yield* store.forget("capped");
        expect(yield* store.log("capped")).toEqual([]);
      }),
    ));
});

describe("export and import", () => {
  test("a backup of the library restores every score, its doc and its history, into an empty browser", async () => {
    const backup = await run(
      Effect.gen(function* () {
        const one = yield* makeScore("One", BLANK);
        const two = yield* makeScore("Two", {
          measures: ["q 5/6 |"],
          tuning: ["D", "A", "D", "G", "B", "E"],
        });

        yield* make(one, [put(0, 1, "q 1/6 |"), put(1, 0, "q 2/6 |")]);

        return { text: yield* exportBackup, one, two };
      }),
    );

    await run(
      Effect.gen(function* () {
        expect(yield* readScores).toEqual([]);
        const done = yield* importFile("backup.json", backup.text);

        expect(done.ok).toBe(true);
        expect((yield* readScores).map(({ title }) => title)).toEqual(["Two", "One"]);
        expect((yield* docOf(backup.one)).pipe(Option.map(({ doc }) => doc.measures))).toEqual(
          Option.some(["q 1/6 |", "q 2/6 |"]),
        );
        expect((yield* docOf(backup.two)).pipe(Option.map(({ doc }) => doc.tuning))).toEqual(
          Option.some(["D", "A", "D", "G", "B", "E"]),
        );
        expect((yield* entriesOf(backup.one)).map(({ seq }) => seq)).toEqual([2, 1]);
        // The history works on what came in.
        expect((yield* docAt(backup.one, 1)).pipe(Option.map((doc) => doc.measures))).toEqual(
          Option.some(["q 1/6 |"]),
        );
        // Importing it again changes nothing.
        yield* importFile("backup.json", backup.text);
        expect(yield* readScores).toHaveLength(2);
      }),
    );
  });

  test("chord changes make a score of rests with chord markers", () =>
    run(
      Effect.gen(function* () {
        const done = yield* newFromChanges("Rhythm", "key: Bb\n| Cm7 F7 | Bbmaj7 | % |");

        expect(done.ok).toBe(true);
        const doc = yield* docOf(done.open ?? "");

        expect(Option.map(doc, ({ doc: d }) => d.measures)).toEqual(
          Option.some(["@key:Bb @Cm7 h r @F7 h r |", "@Bbmaj7 w r |", "@Bbmaj7 w r |"]),
        );
        const bad = yield* newFromChanges("Bad", "| Dm7 | Hm7 |");

        expect(bad).toMatchObject({ ok: false, open: null });
        expect(bad.message).toContain("Bar 2");
        expect(yield* readScores).toHaveLength(1);
      }),
    ));

  test("a file that is not a backup is refused", () =>
    run(
      Effect.gen(function* () {
        const done = yield* importFile("nope.json", '{"hello":1}');

        expect(done.ok).toBe(false);
        expect(yield* readScores).toEqual([]);
      }),
    ));

  test("a downloaded score imports as a new score with its title and tuning", () =>
    run(
      Effect.gen(function* () {
        const id = yield* makeScore("Riff", {
          measures: ["q 1/6 |", "q 2/6 |"],
          tuning: ["D", "A", "D", "G", "B", "E"],
        });
        const exported = Option.getOrThrow(yield* exportText(id));

        expect(exported.text).toBe("# Riff\n# tuning: D A D G B E\nq 1/6 |\nq 2/6 |\n");
        const done = yield* importFile("Copy of Riff.txt", exported.text);

        expect(done.ok).toBe(true);
        const copy = (yield* readScores).find((score) => score.id === done.open);

        expect(copy?.title).toBe("Copy of Riff");
        expect(
          (yield* docOf(done.open ?? "")).pipe(Option.map(({ doc }) => [doc.measures, doc.tuning])),
        ).toEqual(
          Option.some([
            ["q 1/6 |", "q 2/6 |"],
            ["D", "A", "D", "G", "B", "E"],
          ]),
        );
      }),
    ));

  test("plain tab text imports in standard tuning; text that is not a tab is refused", () =>
    run(
      Effect.gen(function* () {
        const plain = yield* importFile("riff.tab", "# verse\nq 0/6 2/6 | q 3/6 |\n");

        expect(plain.ok).toBe(true);
        expect(
          (yield* docOf(plain.open ?? "")).pipe(
            Option.map(({ doc }) => [doc.measures.length, doc.tuning]),
          ),
        ).toEqual(Option.some([2, ["E", "B", "G", "D", "A", "E"]]));
        for (const text of ["", "no bars here"]) {
          const bad = yield* importFile("bad.txt", text);

          expect(bad.ok).toBe(false);
          expect(bad.open).toBe(null);
        }
        expect(yield* readScores).toHaveLength(1);
      }),
    ));
});
