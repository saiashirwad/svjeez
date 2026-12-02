import { Context, Effect, Layer, Option, Schema } from "effect";
import { Op } from "tab-sync/core";

/** What the library keeps between visits: the last `me` and score list the server sent, and a score's variations (see variations.ts). */
export type Cached = "me" | "scores" | `variations:${string}`;

/** A change made while offline, waiting for its turn: `key` orders the queue. */
export interface Queued {
  readonly key: number;
  readonly json: string;
}

/** One edit of a score kept on this device: its seq, when, the op, and the ops that take it back. */
export const LogEntry = Schema.Struct({
  seq: Schema.Int,
  at: Schema.Finite,
  op: Op,
  undo: Schema.Array(Op),
});
export type LogEntry = typeof LogEntry.Type;

const Logged = Schema.fromJsonString(LogEntry);

/** The most edits of a score the log keeps: the oldest go first. */
export const LOG_CAP = 2000;

const KV = "kv";
const QUEUE = "queue";
const LOG = "log";

/** The log's keys for a score, in seq order: `<score>\0<seq, padded>`. */
const logKey = (scoreId: string, seq: number) => `${scoreId}\0${String(seq).padStart(12, "0")}`;
const logRange = (scoreId: string) => IDBKeyRange.bound(`${scoreId}\0`, `${scoreId}\0\u{ffff}`);

/** One IndexedDB request in its own transaction; a failed one reads as nothing. */
const run = <A>(
  database: IDBDatabase,
  store: string,
  mode: IDBTransactionMode,
  use: (objects: IDBObjectStore) => IDBRequest<A>,
) =>
  Effect.callback<A | undefined>((resume) => {
    try {
      const request = use(database.transaction(store, mode).objectStore(store));

      request.onsuccess = () => resume(Effect.succeed(request.result));
      request.onerror = () => resume(Effect.undefined);
    } catch {
      resume(Effect.undefined);
    }
  });

/**
 * The library kept for offline use, as JSON text: the cached `me` and scores, and the queue of changes made without a
 * connection; and the log of each score's edits on this device. IndexedDB (database `tab-player-library`, apart from the score replicas' `tab-sync`), or memory where
 * there is no IndexedDB, as in tests.
 */
export class LibraryStore extends Context.Service<
  LibraryStore,
  {
    readonly read: (name: Cached) => Effect.Effect<string | undefined>;
    readonly write: (name: Cached, json: string) => Effect.Effect<void>;
    /** Adds to the end of the queue. */
    readonly push: (json: string) => Effect.Effect<void>;
    /** The queue, oldest first. */
    readonly queue: Effect.Effect<ReadonlyArray<Queued>>;
    readonly remove: (key: number) => Effect.Effect<void>;
    /** Adds edits to a score's log, then drops the oldest beyond `LOG_CAP`. An edit of a seq the log has replaces it. */
    readonly append: (scoreId: string, entries: ReadonlyArray<LogEntry>) => Effect.Effect<void>;
    /** A score's log, newest first. */
    readonly log: (scoreId: string) => Effect.Effect<ReadonlyArray<LogEntry>>;
    /** Forgets a score's log. */
    readonly forget: (scoreId: string) => Effect.Effect<void>;
  }
>()("tab-player/LibraryStore") {
  static readonly layer = Layer.effect(
    LibraryStore,
    Effect.gen(function* () {
      const db =
        typeof indexedDB === "undefined"
          ? undefined
          : yield* Effect.callback<IDBDatabase | undefined>((resume) => {
              const request = indexedDB.open("tab-player-library", 2);

              request.onupgradeneeded = () => {
                const names = request.result.objectStoreNames;

                if (!names.contains(KV)) {
                  request.result.createObjectStore(KV);
                }
                if (!names.contains(QUEUE)) {
                  request.result.createObjectStore(QUEUE, { autoIncrement: true });
                }
                if (!names.contains(LOG)) {
                  request.result.createObjectStore(LOG);
                }
              };
              request.onsuccess = () => resume(Effect.succeed(request.result));
              request.onerror = () => resume(Effect.undefined);
            });
      const memory = new Map<string, string>();
      const waiting: Array<Queued> = [];
      const logs = new Map<string, Map<number, LogEntry>>();
      let last = 0;

      return LibraryStore.of({
        read: (name) =>
          db === undefined
            ? Effect.sync(() => memory.get(name))
            : Effect.map(
                run(db, KV, "readonly", (objects) => objects.get(name)),
                (value) => (typeof value === "string" ? value : undefined),
              ),
        write: (name, json) =>
          db === undefined
            ? Effect.sync(() => void memory.set(name, json))
            : Effect.asVoid(run(db, KV, "readwrite", (objects) => objects.put(json, name))),
        push: (json) =>
          db === undefined
            ? Effect.sync(() => void waiting.push({ key: ++last, json }))
            : Effect.asVoid(run(db, QUEUE, "readwrite", (objects) => objects.add(json))),
        queue:
          db === undefined
            ? Effect.sync(() => [...waiting])
            : Effect.callback<ReadonlyArray<Queued>>((resume) => {
                try {
                  const transaction = db.transaction(QUEUE, "readonly");
                  const objects = transaction.objectStore(QUEUE);
                  const keys = objects.getAllKeys();
                  const values = objects.getAll();

                  transaction.oncomplete = () =>
                    resume(
                      Effect.succeed(
                        keys.result.flatMap((key, index) => {
                          const json: unknown = values.result[index];

                          return typeof key === "number" && typeof json === "string"
                            ? [{ key, json }]
                            : [];
                        }),
                      ),
                    );
                  transaction.onerror = () => resume(Effect.succeed([]));
                } catch {
                  resume(Effect.succeed([]));
                }
              }),
        remove: (key) =>
          db === undefined
            ? Effect.sync(() => {
                const at = waiting.findIndex((queued) => queued.key === key);

                if (at >= 0) {
                  waiting.splice(at, 1);
                }
              })
            : Effect.asVoid(run(db, QUEUE, "readwrite", (objects) => objects.delete(key))),
        append: (scoreId, entries) =>
          db === undefined
            ? Effect.sync(() => {
                const kept = logs.get(scoreId) ?? new Map<number, LogEntry>();

                for (const entry of entries) {
                  kept.set(entry.seq, entry);
                }
                for (const seq of [...kept.keys()].toSorted((a, b) => a - b).slice(0, -LOG_CAP)) {
                  kept.delete(seq);
                }
                logs.set(scoreId, kept);
              })
            : Effect.callback<void>((resume) => {
                try {
                  const transaction = db.transaction(LOG, "readwrite");
                  const objects = transaction.objectStore(LOG);

                  for (const entry of entries) {
                    objects.put(JSON.stringify(entry), logKey(scoreId, entry.seq));
                  }
                  const keys = objects.getAllKeys(logRange(scoreId));

                  keys.onsuccess = () => {
                    for (const key of keys.result.slice(0, -LOG_CAP)) {
                      objects.delete(key);
                    }
                  };
                  transaction.oncomplete = () => resume(Effect.void);
                  transaction.onerror = () => resume(Effect.void);
                  transaction.onabort = () => resume(Effect.void);
                } catch {
                  resume(Effect.void);
                }
              }),
        log: (scoreId) =>
          db === undefined
            ? Effect.sync(() =>
                [...(logs.get(scoreId)?.values() ?? [])].toSorted((a, b) => b.seq - a.seq),
              )
            : Effect.map(
                run(db, LOG, "readonly", (objects) => objects.getAll(logRange(scoreId))),
                (values) =>
                  (values ?? [])
                    .flatMap((json: unknown) =>
                      Option.toArray(Schema.decodeUnknownOption(Logged)(json)),
                    )
                    .toReversed(),
              ),
        forget: (scoreId) =>
          db === undefined
            ? Effect.sync(() => void logs.delete(scoreId))
            : Effect.asVoid(
                run(db, LOG, "readwrite", (objects) => objects.delete(logRange(scoreId))),
              ),
      });
    }),
  );
}
