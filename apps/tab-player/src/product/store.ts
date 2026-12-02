import { Context, Effect, Layer } from "effect";

/** What the library keeps between visits: the last `me` and score list the server sent. */
export type Cached = "me" | "scores";

/** A change made while offline, waiting for its turn: `key` orders the queue. */
export interface Queued {
  readonly key: number;
  readonly json: string;
}

const KV = "kv";
const QUEUE = "queue";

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
 * connection. IndexedDB (database `tab-player-library`, apart from the score replicas' `tab-sync`), or memory where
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
  }
>()("tab-player/LibraryStore") {
  static readonly layer = Layer.effect(
    LibraryStore,
    Effect.gen(function* () {
      const db =
        typeof indexedDB === "undefined"
          ? undefined
          : yield* Effect.callback<IDBDatabase | undefined>((resume) => {
              const request = indexedDB.open("tab-player-library", 1);

              request.onupgradeneeded = () => {
                request.result.createObjectStore(KV);
                request.result.createObjectStore(QUEUE, { autoIncrement: true });
              };
              request.onsuccess = () => resume(Effect.succeed(request.result));
              request.onerror = () => resume(Effect.undefined);
            });
      const memory = new Map<string, string>();
      const waiting: Array<Queued> = [];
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
      });
    }),
  );
}
