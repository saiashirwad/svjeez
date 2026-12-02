import { Effect, Option, Schema } from "effect";
import type { Reply } from "./api.ts";
import type { ScoreItem } from "./model.ts";
import { LibraryStore } from "./store.ts";

/**
 * A change to the library, made on this page and waiting to reach the server. Each says the whole of what it sets, so
 * sending one again (after an answer was lost) changes nothing: `Create` is `PUT /scores/:id`, which makes the score
 * only if there is none.
 */
export const Mutation = Schema.Union([
  Schema.TaggedStruct("Create", { id: Schema.String, title: Schema.String }),
  Schema.TaggedStruct("Patch", {
    id: Schema.String,
    title: Schema.optionalKey(Schema.String),
    tags: Schema.optionalKey(Schema.Array(Schema.String)),
  }),
  Schema.TaggedStruct("Delete", { id: Schema.String }),
]);
export type Mutation = typeof Mutation.Type;

const Json = Schema.fromJsonString(Mutation);

/** The library as the page shows it once `mutation` has happened. */
export const applyMutation = (
  scores: ReadonlyArray<ScoreItem>,
  mutation: Mutation,
  now: number,
): ReadonlyArray<ScoreItem> => {
  switch (mutation._tag) {
    case "Create":
      return scores.some((score) => score.id === mutation.id)
        ? scores
        : [
            {
              id: mutation.id,
              title: mutation.title,
              tags: [],
              created: now,
              updated: now,
              role: "owner",
            },
            ...scores,
          ];
    case "Patch":
      return scores.map((score) =>
        score.id === mutation.id
          ? {
              ...score,
              title: mutation.title ?? score.title,
              tags: mutation.tags ?? score.tags,
              updated: now,
            }
          : score,
      );
    case "Delete":
      return scores.filter((score) => score.id !== mutation.id);
  }
};

/** The request that makes a mutation happen on the server. */
export const requestOf = (mutation: Mutation) => {
  const path = `/scores/${encodeURIComponent(mutation.id)}`;

  switch (mutation._tag) {
    case "Create":
      return { method: "PUT", path, body: { title: mutation.title } };
    case "Patch":
      return {
        method: "PATCH",
        path,
        // What is not set is left out of the JSON, so the server leaves it be.
        body: { title: mutation.title, tags: mutation.tags },
      };
    case "Delete":
      return { method: "DELETE", path, body: undefined };
  }
};

/**
 * Whether the server's answer ends a mutation's wait: any answer does but the ones that say "not now" (nothing
 * reached it, it failed, or it is busy), since a refusal such as 404 (the score is gone) or 409 will not change.
 */
export const answered = (status: number) => status !== 0 && status < 500 && status !== 429;

/** Adds a mutation to the end of the queue. */
export const enqueue = (mutation: Mutation) =>
  Effect.gen(function* () {
    const store = yield* LibraryStore;

    yield* store.push(JSON.stringify(mutation));
  });

/** The mutations waiting, oldest first; one that does not read is dropped. */
export const waiting = Effect.gen(function* () {
  const store = yield* LibraryStore;
  const queued = yield* store.queue;

  return queued.flatMap(({ key, json }) =>
    Option.match(Schema.decodeOption(Json)(json), {
      onSome: (mutation) => [{ key, mutation }],
      onNone: () => [],
    }),
  );
});

/**
 * Sends the queue in order, each mutation once it is the oldest, and takes each off when the server has answered it.
 * Stops at the first that was not answered, so later ones never get ahead of an earlier one. Answers how many are left.
 */
export const drain = (send: (mutation: Mutation) => Effect.Effect<Reply>) =>
  Effect.gen(function* () {
    const store = yield* LibraryStore;
    const queued = yield* waiting;

    for (const [index, { key, mutation }] of queued.entries()) {
      const { status } = yield* send(mutation);

      if (!answered(status)) {
        return queued.length - index;
      }
      yield* store.remove(key);
    }

    return 0;
  });
