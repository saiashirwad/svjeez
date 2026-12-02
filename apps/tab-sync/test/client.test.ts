import { describe, expect, test } from "bun:test";
import { Effect, Stream } from "effect";
import { connect, initial, local, OfflineStore, receive, statusOf } from "../src/client.ts";
import type { SyncStatus } from "../src/client.ts";
import type { Op } from "../src/core.ts";
import { doc, line } from "./helpers.ts";

const insert: Op = { _tag: "ReplaceMeasures", from: 0, count: 0, lines: [line(1)] };

describe("statusOf", () => {
  const synced = receive(initial(), { _tag: "Snapshot", seq: 0, doc: doc([line(2)]) }).state;

  test("connecting until the first Snapshot", () => {
    expect(statusOf(initial(), "connecting")).toBe("connecting");
    expect(statusOf(initial(), "open")).toBe("connecting");
    expect(statusOf(synced, "connecting")).toBe("connecting");
  });
  test("synced with nothing pending, syncing with pending edits", () => {
    expect(statusOf(synced, "open")).toBe("synced");
    expect(statusOf(local(synced, "a", insert), "open")).toBe("syncing");
  });
  test("offline whenever the socket is closed", () => {
    expect(statusOf(initial(), "closed")).toBe("offline");
    expect(statusOf(synced, "closed")).toBe("offline");
  });
});

describe("connect status", () => {
  test("connecting, synced, offline when the server closes, synced again after the reconnect", async () => {
    let sockets = 0;
    const server = Bun.serve({
      port: 0,
      fetch: (request, self) => (self.upgrade(request) ? undefined : new Response("no")),
      websocket: {
        open: (ws) => {
          sockets++;
          ws.send(JSON.stringify({ _tag: "Snapshot", seq: 0, doc: doc([line(1)]) }));
          if (sockets === 1) {
            setTimeout(() => ws.close(), 100);
          }
        },
        message: () => {},
      },
    });
    const seen: Array<SyncStatus> = [];

    try {
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const connection = yield* connect({
              url: `ws://localhost:${server.port}/`,
              scoreId: "status-test",
              clientId: "c",
            });

            yield* connection.status.pipe(
              Stream.tap((status) => Effect.sync(() => seen.push(status))),
              Stream.takeUntil((status) => status === "synced" && seen.includes("offline")),
              Stream.runDrain,
              Effect.timeout("5 seconds"),
            );
          }).pipe(Effect.provide(OfflineStore.layer)),
        ),
      );
    } finally {
      await server.stop(true);
    }
    expect(seen).toEqual(["connecting", "synced", "offline", "synced"]);
  });
});

describe("OfflineStore", () => {
  test("keeps JSON per kind and score, and moves an entry an older version left in localStorage over once", async () => {
    const legacy = new Map([
      ["tab-sync:s1", JSON.stringify([{ id: "old", op: insert }])],
      ["tab-player:doc:s1", JSON.stringify(doc([line(1)]))],
    ]);

    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => legacy.get(key) ?? null,
        removeItem: (key: string) => legacy.delete(key),
      },
    });
    const submitted: Array<unknown> = [];
    const server = Bun.serve({
      port: 0,
      fetch: (request, self) => (self.upgrade(request) ? undefined : new Response("no")),
      websocket: {
        open: (ws) => {
          ws.send(JSON.stringify({ _tag: "Snapshot", seq: 0, doc: doc([line(2)]) }));
        },
        message: (_, text) => void submitted.push(JSON.parse(String(text))),
      },
    });

    try {
      const kept = await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const store = yield* OfflineStore;
            const view = yield* store.get("view", "s1");

            yield* store.set("view", "s2", "{}");
            const connection = yield* connect({
              url: `ws://localhost:${server.port}/`,
              scoreId: "s1",
              clientId: "c",
            });

            // The restored edit is on the first view, and goes to the server.
            const first = yield* connection.view.pipe(Stream.runHead);

            while (submitted.length === 0) {
              yield* Effect.sleep("10 millis");
            }

            return {
              view,
              first,
              other: yield* store.get("view", "s2"),
              pending: yield* store.get("pending", "s1"),
              missing: yield* store.get("pending", "nope"),
            };
          }).pipe(Effect.provide(OfflineStore.layer), Effect.timeout("5 seconds")),
        ),
      );

      expect(kept.view).toBe(JSON.stringify(doc([line(1)])));
      expect(kept.other).toBe("{}");
      expect(kept.missing).toBeUndefined();
      expect(JSON.parse(kept.pending ?? "[]")).toEqual([{ id: "old", op: insert }]);
      expect(kept.first._tag === "Some" && kept.first.value.measures).toEqual([line(1), line(2)]);
      expect(legacy.size).toBe(0);
      expect(submitted).toEqual([{ _tag: "Submit", id: "old", base: 0, op: insert }]);
    } finally {
      await server.stop(true);
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
});
