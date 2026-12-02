import { describe, expect, test } from "bun:test";
import { Effect } from "effect";
import type { Reply } from "./api.ts";
import type { ScoreItem } from "./model.ts";
import { answered, applyMutation, drain, enqueue, requestOf, waiting } from "./queue.ts";
import type { Mutation } from "./queue.ts";
import { LibraryStore } from "./store.ts";

const item = (id: string, title = "Untitled"): ScoreItem => ({
  id,
  title,
  tags: [],
  created: 1,
  updated: 1,
  role: "owner",
});

/** A queue of mutations in a memory store, and a server that answers each with `status(mutation)`, noting what it was sent. */
const session = (mutations: ReadonlyArray<Mutation>, status: (sent: Mutation) => number) =>
  Effect.gen(function* () {
    const sent: Array<Mutation> = [];

    for (const mutation of mutations) {
      yield* enqueue(mutation);
    }
    const left = yield* drain((mutation) => {
      sent.push(mutation);

      return Effect.succeed<Reply>({ status: status(mutation), data: null });
    });

    return { sent, left, queue: (yield* waiting).map(({ mutation }) => mutation) };
  }).pipe(Effect.provide(LibraryStore.layer), Effect.runPromise);

/** The queue hands back mutations it read from storage, not the objects put in. */
const is = (a: Mutation, b: Mutation) => JSON.stringify(a) === JSON.stringify(b);

const made: Mutation = { _tag: "Create", id: "aaaaaaaaaaaa", title: "Riff" };
const renamed: Mutation = { _tag: "Patch", id: "aaaaaaaaaaaa", title: "Blues" };
const tagged: Mutation = { _tag: "Patch", id: "aaaaaaaaaaaa", tags: ["x"] };
const removed: Mutation = { _tag: "Delete", id: "aaaaaaaaaaaa" };

describe("the library as mutations change it", () => {
  test("a created score comes first, owned, and creating it twice is the same", () => {
    const once = applyMutation([item("b")], made, 9);

    expect(once.map(({ id }) => id)).toEqual(["aaaaaaaaaaaa", "b"]);
    expect(once[0]).toEqual({ ...item("aaaaaaaaaaaa", "Riff"), created: 9, updated: 9 });
    expect(applyMutation(once, made, 10)).toBe(once);
  });

  test("a patch sets only what it says, and again changes nothing more", () => {
    const start = [{ ...item("aaaaaaaaaaaa", "Riff"), tags: ["old"] }];
    const titled = applyMutation(start, renamed, 5);

    expect([titled[0]?.title, titled[0]?.tags]).toEqual(["Blues", ["old"]]);
    expect(applyMutation(titled, renamed, 5)).toEqual(titled);
    expect(applyMutation(titled, tagged, 6)[0]?.tags).toEqual(["x"]);
  });

  test("a delete takes it away, and a patch of a score that is gone does nothing", () => {
    expect(applyMutation([item("aaaaaaaaaaaa")], removed, 1)).toEqual([]);
    expect(applyMutation([], renamed, 1)).toEqual([]);
  });
});

describe("what is sent for a mutation", () => {
  test("a create is a PUT, and a patch sends only what it sets", () => {
    expect(requestOf(made)).toEqual({
      method: "PUT",
      path: "/scores/aaaaaaaaaaaa",
      body: { title: "Riff" },
    });
    expect(JSON.stringify(requestOf(renamed).body)).toBe('{"title":"Blues"}');
    expect(JSON.stringify(requestOf(tagged).body)).toBe('{"tags":["x"]}');
    expect(requestOf(removed).method).toBe("DELETE");
  });

  test('an answer ends the wait unless it says "not now"', () => {
    expect([200, 201, 400, 403, 404, 409].map(answered)).toEqual(Array(6).fill(true));
    expect([0, 500, 503, 429].map(answered)).toEqual(Array(4).fill(false));
  });
});

describe("the queue", () => {
  test("is sent in the order it was made, and is empty after", async () => {
    const { sent, left, queue } = await session([made, renamed, tagged, removed], () => 200);

    expect(sent).toEqual([made, renamed, tagged, removed]);
    expect([left, queue]).toEqual([0, []]);
  });

  test("stops at the first the server did not answer: later ones never get ahead of it", async () => {
    const { sent, left, queue } = await session([made, renamed, tagged], (mutation) =>
      is(mutation, renamed) ? 0 : 200,
    );

    expect(sent).toEqual([made, renamed]);
    expect(left).toBe(2);
    expect(queue).toEqual([renamed, tagged]);
  });

  test("sent again after a failure, it goes on from where it stopped, once each", async () => {
    const store = LibraryStore.layer;
    const sent: Array<Mutation> = [];
    let down = true;
    const send = (mutation: Mutation) => {
      sent.push(mutation);

      return Effect.succeed<Reply>({
        status: down && is(mutation, renamed) ? 503 : is(mutation, made) ? 201 : 200,
        data: null,
      });
    };
    const result = await Effect.gen(function* () {
      yield* enqueue(made);
      yield* enqueue(renamed);
      const first = yield* drain(send);

      down = false;
      const second = yield* drain(send);
      const third = yield* drain(send);

      return [first, second, third];
    }).pipe(Effect.provide(store), Effect.runPromise);

    expect(result).toEqual([1, 0, 0]);
    expect(sent).toEqual([made, renamed, renamed]);
  });

  test("a refusal (the score is gone, the id is taken) is dropped and the rest go on", async () => {
    const { sent, queue } = await session([made, renamed, removed], (mutation) =>
      is(mutation, made) ? 409 : is(mutation, renamed) ? 404 : 200,
    );

    expect(sent).toEqual([made, renamed, removed]);
    expect(queue).toEqual([]);
  });
});
