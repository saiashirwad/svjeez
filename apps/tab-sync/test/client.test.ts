import { describe, expect, test } from "bun:test";
import { Effect, Layer, Schema, Stream } from "effect";
import { edit, initial, local, receive, statusOf, view } from "../src/client.ts";
import { connect, ReplicaStore, Socket, Tabs } from "../src/replica.ts";
import type { SyncStatus } from "../src/client.ts";
import { accept } from "../src/core.ts";
import type { Op, ServerState } from "../src/core.ts";
import { ClientMessage } from "../src/protocol.ts";
import type { ServerMessage } from "../src/protocol.ts";
import { doc, line } from "./helpers.ts";

/** One tab, a store in memory, and real WebSockets. */
const alone = Layer.mergeAll(ReplicaStore.memory, Tabs.single, Socket.layer);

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
    expect(statusOf(local(synced, "t", "a", insert), "open")).toBe("syncing");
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
    const made = edit(moved, "t", base, [
      { id: "a", op: { _tag: "ReplaceMeasures", from: 1, count: 1, lines: [line(5)] } },
      { id: "b", op: { _tag: "ReplaceMeasures", from: 3, count: 0, lines: [line(6)] } },
    ]);

    expect(view(made).measures).toEqual([line(9), line(1), line(5), line(3), line(6)]);
    expect(made.tabs.t?.made).toBe(1);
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
              tab: "c",
            });

            yield* connection.status.pipe(
              Stream.map(({ status }) => status),
              Stream.tap((status) => Effect.sync(() => seen.push(status))),
              Stream.takeUntil((status) => status === "synced" && seen.includes("offline")),
              Stream.runDrain,
              Effect.timeout("5 seconds"),
            );
          }).pipe(Effect.provide(alone)),
        ),
      );
    } finally {
      await server.stop(true);
    }
    expect(seen).toEqual(["connecting", "synced", "offline", "synced"]);
  });
});

describe("a saved replica", () => {
  test("shows at once, with the edit not yet confirmed on it, and the edit goes to the server", async () => {
    const submitted: Array<unknown> = [];
    let open = false;
    const server = Bun.serve({
      port: 0,
      fetch: (request, self) => (self.upgrade(request) ? undefined : new Response("no")),
      websocket: {
        open: (ws) => {
          open = true;
          ws.send(JSON.stringify({ _tag: "Snapshot", seq: 0, doc: doc([line(2)]) }));
        },
        message: (_, text) => void submitted.push(JSON.parse(String(text))),
      },
    });

    try {
      const first = await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const store = yield* ReplicaStore;

            yield* store.save("s1", {
              client: "c",
              state: {
                ...initial(),
                seq: 0,
                confirmed: doc([line(2)]),
                pending: [{ id: "old", op: insert, tab: "" }],
              },
            });
            const connection = yield* connect({
              url: `ws://localhost:${server.port}/`,
              scoreId: "s1",
              tab: "c",
            });
            const shown = yield* connection.view.pipe(Stream.runHead);
            const before = open;

            while (submitted.length === 0) {
              yield* Effect.sleep("10 millis");
            }

            return { shown, before };
          }).pipe(Effect.provide(alone), Effect.timeout("5 seconds")),
        ),
      );

      expect(first.before).toBe(false);
      expect(first.shown._tag === "Some" && first.shown.value.doc.measures).toEqual([
        line(1),
        line(2),
      ]);
      expect(submitted).toEqual([{ _tag: "Submit", id: "old", base: 0, op: insert }]);
    } finally {
      await server.stop(true);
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
              tab: "c",
            });
            while (urls.length < 2) {
              yield* Effect.sleep("10 millis");
            }
          }).pipe(Effect.provide(alone), Effect.timeout("5 seconds")),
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
              tab: "c",
            });

            yield* connection.status.pipe(
              Stream.map(({ status }) => status),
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
          }).pipe(Effect.provide(alone)),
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
        return yield* ReplicaStore;
      }).pipe(Effect.provide(ReplicaStore.memory)),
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
              tab: "c",
            });

            return yield* body(connection);
          }).pipe(
            Effect.provide(
              Layer.mergeAll(Layer.succeed(ReplicaStore, store), Tabs.single, Socket.layer),
            ),
            Effect.timeout("5 seconds"),
          ),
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
          // `submit` resolves once the replica with the edit is saved.
          const saved = yield* store.load("reload-test");

          expect(saved._tag === "Some" && saved.value.state.pending.length).toBe(1);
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
            Stream.map(({ status }) => status),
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
