import { describe, expect, test } from "bun:test";
import { Effect, Layer, Schema, Stream } from "effect";
import {
  connect,
  edit,
  initial,
  local,
  OfflineStore,
  receive,
  statusOf,
  view,
} from "../src/client.ts";
import type { SyncStatus } from "../src/client.ts";
import { accept } from "../src/core.ts";
import type { Op, ServerState } from "../src/core.ts";
import { ClientMessage } from "../src/protocol.ts";
import type { ServerMessage } from "../src/protocol.ts";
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

describe("edit", () => {
  test("an edit made on a doc the view has moved on from lands on the measure it was made on", () => {
    const base = doc([line(1), line(2), line(3)]);
    const synced = receive(initial(), { _tag: "Snapshot", seq: 0, doc: base }).state;
    // Someone else inserts a measure at the start while the page still shows `base`.
    const moved = receive(synced, {
      _tag: "Applied",
      seq: 1,
      id: "theirs",
      client: "other",
      op: { _tag: "ReplaceMeasures", from: 0, count: 0, lines: [line(9)] },
    }).state;
    const made = edit(moved, base, [
      { id: "a", op: { _tag: "ReplaceMeasures", from: 1, count: 1, lines: [line(5)] } },
      { id: "b", op: { _tag: "ReplaceMeasures", from: 3, count: 0, lines: [line(6)] } },
    ]);

    expect(view(made).measures).toEqual([line(9), line(1), line(5), line(3), line(6)]);
    expect(made.made).toBe(1);
    expect(made.pending.map(({ id }) => id)).toEqual(["a", "b"]);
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
      expect(kept.first._tag === "Some" && kept.first.value.doc.measures).toEqual([
        line(1),
        line(2),
      ]);
      expect(legacy.size).toBe(0);
      expect(submitted).toEqual([{ _tag: "Submit", id: "old", base: 0, op: insert }]);
    } finally {
      await server.stop(true);
      Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
});

describe("connect reconnect", () => {
  test("a reconnect says the last seq it saw, so the server can send what it missed", async () => {
    const urls: Array<string> = [];
    const server = Bun.serve({
      port: 0,
      fetch: (request, self) => {
        urls.push(request.url);

        return self.upgrade(request) ? undefined : new Response("no");
      },
      websocket: {
        open: (ws) => {
          ws.send(JSON.stringify({ _tag: "Snapshot", seq: 7, doc: doc([line(1)]) }));
          if (urls.length === 1) {
            setTimeout(() => ws.close(), 50);
          }
        },
        message: () => {},
      },
    });

    try {
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            yield* connect({
              url: `ws://localhost:${server.port}/`,
              scoreId: "since-test",
              clientId: "c",
            });
            while (urls.length < 2) {
              yield* Effect.sleep("10 millis");
            }
          }).pipe(Effect.provide(OfflineStore.layer), Effect.timeout("5 seconds")),
        ),
      );
    } finally {
      await server.stop(true);
    }
    expect(urls.map((url) => new URL(url).searchParams.get("since"))).toEqual([null, "7"]);
  });
});

describe("connect offline", () => {
  test("the browser going offline shows as offline at once, though the socket has not closed", async () => {
    const server = Bun.serve({
      port: 0,
      fetch: (request, self) => (self.upgrade(request) ? undefined : new Response("no")),
      websocket: {
        open: (ws) => {
          ws.send(JSON.stringify({ _tag: "Snapshot", seq: 0, doc: doc([line(1)]) }));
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
              scoreId: "offline-test",
              clientId: "c",
            });

            yield* connection.status.pipe(
              Stream.tap((status) =>
                Effect.sync(() => {
                  seen.push(status);
                  if (status === "synced" && !seen.includes("offline")) {
                    dispatchEvent(new Event("offline"));
                  }
                }),
              ),
              Stream.takeUntil((status) => status === "offline"),
              Stream.runDrain,
              Effect.timeout("5 seconds"),
            );
          }).pipe(Effect.provide(OfflineStore.layer)),
        ),
      );
    } finally {
      await server.stop(true);
    }
    expect(seen).toEqual(["connecting", "synced", "offline"]);
  });
});

describe("connect reload", () => {
  test("an edit made offline, a reload and edits by others in between converge on the measure it was made on", async () => {
    let server: ServerState = { doc: doc([line(1), line(2), line(3)]), seq: 0, log: [] };
    let hold = false;
    const urls: Array<string> = [];
    const sockets = new Set<{ send: (text: string) => void }>();
    const listen = Bun.serve({
      port: 0,
      fetch: (request, self) => {
        urls.push(request.url);

        return self.upgrade(request, { data: request.url }) ? undefined : new Response("no");
      },
      websocket: {
        data: "",
        open: (ws) => {
          const since = Number(new URL(ws.data).searchParams.get("since") ?? server.seq);

          sockets.add(ws);
          for (const entry of server.log.filter((each) => each.seq > since)) {
            ws.send(JSON.stringify({ _tag: "Applied", ...entry }));
          }
          ws.send(JSON.stringify({ _tag: "Snapshot", seq: server.seq, doc: server.doc }));
        },
        close: (ws) => void sockets.delete(ws),
        message: (ws, text) => {
          const message = Schema.decodeUnknownSync(Schema.fromJsonString(ClientMessage))(
            String(text),
          );

          if (!hold) {
            const accepted = accept(server, "c", message);

            server = accepted.server;
            for (const socket of accepted.broadcast ? sockets : [ws]) {
              socket.send(JSON.stringify(accepted.reply satisfies ServerMessage));
            }
          }
        },
      },
    });
    // Both visits share the store, as two page loads share IndexedDB.
    const store = await Effect.runPromise(
      Effect.gen(function* () {
        return yield* OfflineStore;
      }).pipe(Effect.provide(OfflineStore.layer)),
    );
    const visit = <A>(
      body: (connection: Effect.Success<ReturnType<typeof connect>>) => Effect.Effect<A>,
    ) =>
      Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const connection = yield* connect({
              url: `ws://localhost:${listen.port}/`,
              scoreId: "reload-test",
              clientId: "c",
            });

            return yield* body(connection);
          }).pipe(Effect.provide(Layer.succeed(OfflineStore, store)), Effect.timeout("5 seconds")),
        ),
      );

    try {
      // First visit: the server stops answering, the page edits measure 1 and is closed.
      await visit((connection) =>
        Effect.gen(function* () {
          yield* connection.view.pipe(Stream.take(1), Stream.runDrain);
          hold = true;
          yield* connection.submit(doc([line(1), line(2), line(3)]), [
            { _tag: "ReplaceMeasures", from: 1, count: 1, lines: ["q 9/1 |"] },
          ]);
          // The write to the store is a fiber of its own.
          while ((yield* store.get("pending", "reload-test")) === "[]") {
            yield* Effect.sleep("10 millis");
          }
          yield* Effect.sleep("50 millis");
        }),
      );
      // Meanwhile another client puts a measure in front, so the edit's measure moves to 2.
      hold = false;
      server = accept(server, "other", {
        _tag: "Submit",
        id: "other-1",
        base: 0,
        op: { _tag: "ReplaceMeasures", from: 0, count: 0, lines: ["q 5/5 |"] },
      }).server;
      // The reload: the same store, a new connection.
      await visit((connection) =>
        Effect.gen(function* () {
          yield* connection.status.pipe(
            Stream.takeUntil((status) => status === "synced"),
            Stream.filter((status) => status === "synced"),
            Stream.runDrain,
          );
          while (server.seq < 2) {
            yield* Effect.sleep("10 millis");
          }
          yield* Effect.sleep("50 millis");
        }),
      );
    } finally {
      await listen.stop(true);
    }
    expect(new URL(urls[1] ?? "").searchParams.get("since")).toBe("0");
    expect(server.doc.measures).toEqual(["q 5/5 |", line(1), "q 9/1 |", line(3)]);
  });
});
