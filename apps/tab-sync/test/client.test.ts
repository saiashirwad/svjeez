import { describe, expect, test } from "bun:test";
import { Effect, Stream } from "effect";
import { connect, initial, local, receive, statusOf } from "../src/client.ts";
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
          }),
        ),
      );
    } finally {
      await server.stop(true);
    }
    expect(seen).toEqual(["connecting", "synced", "offline", "synced"]);
  });
});
