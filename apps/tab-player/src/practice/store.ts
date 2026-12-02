import { Context, Effect, Layer, Option, PubSub, Schema, Stream } from "effect";
import { Item } from "./model.ts";

const Items = Schema.fromJsonString(Schema.Array(Item));

const decode = (json: unknown): ReadonlyArray<Item> =>
  typeof json === "string"
    ? Option.getOrElse(Schema.decodeOption(Items)(json), (): ReadonlyArray<Item> => [])
    : [];

/** The practice items of every score on this device, as the backup file carries them: by score id. */
export type Everything = Readonly<Record<string, ReadonlyArray<Item>>>;

/**
 * Each score's practice items. IndexedDB database `tab-player-practice` (apart from the library's, so the two evolve
 * alone), one JSON list a score; or memory where there is no IndexedDB, as in tests.
 */
export class PracticeStore extends Context.Service<
  PracticeStore,
  {
    readonly items: (scoreId: string) => Effect.Effect<ReadonlyArray<Item>>;
    /** Replaces a score's items; an empty list forgets the score. */
    readonly put: (scoreId: string, items: ReadonlyArray<Item>) => Effect.Effect<void>;
    readonly all: Effect.Effect<Everything>;
    /** A score's items now, then after every change to them, from this page or an agent's command. */
    readonly watch: (scoreId: string) => Stream.Stream<ReadonlyArray<Item>>;
  }
>()("tab-player/PracticeStore") {
  static readonly layer = Layer.effect(
    PracticeStore,
    Effect.gen(function* () {
      const db =
        typeof indexedDB === "undefined"
          ? undefined
          : yield* Effect.callback<IDBDatabase | undefined>((resume) => {
              const request = indexedDB.open("tab-player-practice", 1);

              request.onupgradeneeded = () => request.result.createObjectStore("items");
              request.onsuccess = () => resume(Effect.succeed(request.result));
              request.onerror = () => resume(Effect.undefined);
            });
      const memory = new Map<string, string>();
      const changes = yield* PubSub.unbounded<string>();

      const items = (scoreId: string) =>
        db === undefined
          ? Effect.sync(() => decode(memory.get(scoreId)))
          : Effect.callback<ReadonlyArray<Item>>((resume) => {
              try {
                const request = db
                  .transaction("items", "readonly")
                  .objectStore("items")
                  .get(scoreId);

                request.onsuccess = () => resume(Effect.succeed(decode(request.result)));
                request.onerror = () => resume(Effect.succeed([]));
              } catch {
                resume(Effect.succeed([]));
              }
            });

      return PracticeStore.of({
        items,
        put: (scoreId, list) =>
          (db === undefined
            ? Effect.sync(() => {
                if (list.length === 0) {
                  memory.delete(scoreId);
                } else {
                  memory.set(scoreId, JSON.stringify(list));
                }
              })
            : Effect.callback<void>((resume) => {
                try {
                  const transaction = db.transaction("items", "readwrite");
                  const objects = transaction.objectStore("items");

                  if (list.length === 0) {
                    objects.delete(scoreId);
                  } else {
                    objects.put(JSON.stringify(list), scoreId);
                  }
                  transaction.oncomplete = () => resume(Effect.void);
                  transaction.onerror = () => resume(Effect.void);
                  transaction.onabort = () => resume(Effect.void);
                } catch {
                  resume(Effect.void);
                }
              })
          ).pipe(Effect.andThen(PubSub.publish(changes, scoreId))),
        all:
          db === undefined
            ? Effect.sync(() =>
                Object.fromEntries([...memory].map(([id, json]) => [id, decode(json)])),
              )
            : Effect.callback<Everything>((resume) => {
                try {
                  const objects = db.transaction("items", "readonly").objectStore("items");
                  const keys = objects.getAllKeys();
                  const values = objects.getAll();

                  values.onsuccess = () =>
                    resume(
                      Effect.succeed(
                        Object.fromEntries(
                          keys.result.map((key, index) => [
                            String(key),
                            decode(values.result[index]),
                          ]),
                        ),
                      ),
                    );
                  values.onerror = () => resume(Effect.succeed({}));
                } catch {
                  resume(Effect.succeed({}));
                }
              }),
        watch: (scoreId) =>
          Stream.concat(
            Stream.fromEffect(items(scoreId)),
            Stream.fromPubSub(changes).pipe(
              Stream.filter((changed) => changed === scoreId),
              Stream.mapEffect(() => items(scoreId)),
            ),
          ),
      });
    }),
  );
}
