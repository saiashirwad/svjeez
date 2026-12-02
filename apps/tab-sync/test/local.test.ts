import { describe, expect, test } from "bun:test";
import { Context, Effect, Layer, Option, Stream } from "effect";
import { initial, local, settle, view } from "../src/client.ts";
import type { Settled } from "../src/client.ts";
import { apply } from "../src/core.ts";
import type { Op } from "../src/core.ts";
import { connect, ReplicaStore, Socket, Tabs } from "../src/replica.ts";
import { doc, STANDARD } from "./helpers.ts";

const put = (from: number, count: number, ...lines: Array<string>): Op => ({
  _tag: "ReplaceMeasures",
  from,
  count,
  lines,
});

describe("settle", () => {
  test("makes pending edits final in order, each with the ops that take it back", () => {
    const start = { ...initial(), seq: 0, confirmed: doc(["q r |"]) };
    const edited = local(
      local(start, "t", "a", put(0, 1, "q 1/6 |"), undefined),
      "t",
      "b",
      put(1, 0, "q 2/6 |"),
      undefined,
    );
    const { state, settled } = settle(edited);

    expect(state.pending).toEqual([]);
    expect(state.seq).toBe(2);
    expect(state.confirmed).toEqual(doc(["q 1/6 |", "q 2/6 |"]));
    // The view, and the undo steps, are as they were.
    expect(view(state)).toEqual(view(edited));
    expect(state.tabs).toEqual(edited.tabs);
    expect(settled.map(({ seq }) => seq)).toEqual([1, 2]);

    // Taking the entries back, newest first, gives the doc before each.
    let back = state.confirmed;

    for (const entry of settled.toReversed()) {
      for (const op of entry.undo) {
        const undone = apply(back, op);

        back = undone.ok ? undone.doc : back;
      }
    }
    expect(back).toEqual(doc(["q r |"]));
  });

  test("drops an edit that does not apply", () => {
    const start = { ...initial(), seq: 0, confirmed: doc(["q r |"]) };
    const { state, settled } = settle(local(start, "t", "a", put(5, 1, "q 1/6 |"), undefined));

    expect(state.pending).toEqual([]);
    expect(state.seq).toBe(0);
    expect(settled).toEqual([]);
  });
});

const layers = Layer.mergeAll(ReplicaStore.memory, Tabs.single, Socket.layer);

describe("a replica with no server", () => {
  test("edits are saved final and logged; undo survives a reload", () =>
    Effect.gen(function* () {
      const context = yield* Layer.build(layers);
      const store = Context.get(context, ReplicaStore);
      const logged: Array<Settled> = [];
      const open = connect({
        url: undefined,
        scoreId: "s",
        tab: "t",
        settled: (entries) => Effect.sync(() => void logged.push(...entries)),
      });

      yield* Effect.gen(function* () {
        const connection = yield* open;

        // A new score is one empty measure; edits are made on the doc the page showed.
        yield* connection.submit(doc(["q r |"], STANDARD), [put(0, 1, "q 1/6 |")]);
        yield* connection.submit(doc(["q 1/6 |"], STANDARD), [put(1, 0, "q 2/6 |")]);
      }).pipe(Effect.scoped, Effect.provideContext(context));

      const saved = yield* store.load("s");

      expect(Option.map(saved, ({ state }) => state.pending.length)).toEqual(Option.some(0));
      expect(Option.map(saved, ({ state }) => state.seq)).toEqual(Option.some(2));
      expect(Option.map(saved, ({ state }) => view(state))).toEqual(
        Option.some(doc(["q 1/6 |", "q 2/6 |"])),
      );
      expect(logged.map(({ seq }) => seq)).toEqual([1, 2]);

      // After a reload (a new connection as the same tab) the last edit is taken back, and logged as one more.
      yield* Effect.gen(function* () {
        const undone = yield* (yield* open).undo("undo");

        expect(undone.done).toBe(true);
      }).pipe(Effect.scoped, Effect.provideContext(context));

      const after = yield* store.load("s");

      expect(Option.map(after, ({ state }) => view(state))).toEqual(Option.some(doc(["q 1/6 |"])));
      expect(logged.map(({ seq }) => seq)).toEqual([1, 2, 3]);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a score this browser never had starts as one empty measure", () =>
    Effect.gen(function* () {
      const connection = yield* connect({ url: undefined, scoreId: "new", tab: undefined });
      const first = yield* Stream.runHead(connection.view);

      expect(Option.map(first, ({ doc: shown }) => shown)).toEqual(
        Option.some(doc(["q r |"], STANDARD)),
      );
    }).pipe(Effect.scoped, Effect.provide(layers), Effect.runPromise));
});
