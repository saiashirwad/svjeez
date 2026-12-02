import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { Effect, Exit, Fiber, Layer, Option, Queue, Scope, Stream } from "effect";
import type { Cause } from "effect";
import { view } from "../src/client.ts";
import type { Dropped } from "../src/client.ts";
import { accept } from "../src/core.ts";
import type { Op, ServerState } from "../src/core.ts";
import type { ServerMessage, Submit } from "../src/protocol.ts";
import { connect, ReplicaStore, Socket, Tabs } from "../src/replica.ts";
import type { Channel, Connection, SocketEvent, TabMessage } from "../src/replica.ts";
import { STANDARD, doc } from "./helpers.ts";

/** Measure `n`, different for every n below 576, so a measure is known by its text. */
const fresh = (n: number) => `q ${n % 24}/2 ${Math.floor(n / 24) % 24}/4 |`;

/** One socket to the fake room: what the client sent and the room has not taken, and what the room sent and the client has not. */
interface Wire {
  readonly client: string;
  readonly queue: Queue.Queue<SocketEvent, Cause.Done>;
  readonly up: Array<typeof Submit.Type>;
  readonly down: Array<ServerMessage>;
}

/** A score's room in memory, as `room.ts` answers (`accept`), with sockets whose messages the test moves one at a time. */
const makeRoom = (measures: ReadonlyArray<string>) => {
  const room = {
    server: { doc: doc(measures), seq: 0, log: [] } as ServerState,
    wires: new Set<Wire>(),
    reachable: true,
    /** The most sockets open at once. */
    most: 0,
  };
  const take = (wire: Wire, submit: typeof Submit.Type) => {
    const accepted = accept(room.server, wire.client, submit);

    room.server = accepted.server;
    for (const each of accepted.broadcast ? room.wires : [wire]) {
      each.down.push(accepted.reply);
    }
  };
  const layer = Layer.succeed(
    Socket,
    Socket.of({
      open: (url) =>
        Stream.callback<SocketEvent>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              if (!room.reachable) {
                Queue.endUnsafe(queue);
                return undefined;
              }
              const target = new URL(url);
              const since = target.searchParams.get("since");
              const wire: Wire = {
                client: target.searchParams.get("client") ?? "",
                queue,
                up: [],
                down: [],
              };

              room.wires.add(wire);
              room.most = Math.max(room.most, room.wires.size);
              Queue.offerUnsafe(queue, {
                _tag: "Opened",
                send: (message) => void wire.up.push(message),
              });
              for (const entry of room.server.log.filter(
                (each) => since !== null && each.seq > Number(since),
              )) {
                wire.down.push({ _tag: "Applied", ...entry });
              }
              wire.down.push({ _tag: "Snapshot", seq: room.server.seq, doc: room.server.doc });

              return wire;
            }),
            (wire) => Effect.sync(() => void (wire && room.wires.delete(wire))),
          ),
        ),
    }),
  );

  return { room, layer, take };
};

/**
 * Web Locks and a BroadcastChannel in memory: a lock is granted in the order asked; a post reaches every other member.
 * `lose` loses the next edit posted, as a leader that closes before it reads it does.
 */
const fakeTabs = () => {
  let losing = false;
  const locks = new Map<string, { held: boolean; waiting: Array<() => void> }>();
  const channels = new Map<string, Set<Queue.Queue<TabMessage>>>();
  const lockOf = (name: string) => {
    const lock = locks.get(name) ?? { held: false, waiting: [] };

    locks.set(name, lock);

    return lock;
  };
  const release = (name: string) =>
    Effect.addFinalizer(() =>
      Effect.sync(() => {
        const lock = lockOf(name);
        const wake = lock.waiting.shift();

        if (wake === undefined) {
          lock.held = false;
        } else {
          wake();
        }
      }),
    );

  const layer = Layer.succeed(
    Tabs,
    Tabs.of({
      lead: (name) =>
        Effect.gen(function* () {
          const lock = lockOf(name);

          yield* Effect.callback<void>((resume) => {
            if (!lock.held) {
              lock.held = true;
              resume(Effect.void);
              return;
            }
            const wake = () => resume(Effect.void);

            lock.waiting.push(wake);

            return Effect.sync(() => {
              lock.waiting = lock.waiting.filter((each) => each !== wake);
            });
          });
          yield* release(name);
        }),
      hold: (name) =>
        Effect.gen(function* () {
          const lock = lockOf(name);

          if (lock.held) {
            return false;
          }
          lock.held = true;
          yield* release(name);

          return true;
        }),
      join: (name) =>
        Effect.gen(function* () {
          const members = channels.get(name) ?? new Set();
          const queue = yield* Queue.unbounded<TabMessage>();

          channels.set(name, members);
          members.add(queue);
          yield* Effect.addFinalizer(() => Effect.sync(() => void members.delete(queue)));

          return {
            post: (message) =>
              Effect.sync(() => {
                if (losing && message._tag === "Edit") {
                  losing = false;
                  return;
                }
                for (const other of members) {
                  if (other !== queue) {
                    Queue.offerUnsafe(other, message);
                  }
                }
              }),
            messages: Stream.fromQueue(queue),
          } satisfies Channel;
        }),
    }),
  );

  return { layer, lose: () => void (losing = true) };
};

/** Lets every fiber run until it waits for something the test does. */
const settle = Effect.gen(function* () {
  for (let n = 0; n < 60; n++) {
    yield* Effect.yieldNow;
  }
});

/** What a user does, or the network, or the browser. Numbers are picked from what exists when it runs. */
type Step =
  | { readonly kind: "edit"; readonly tab: number; readonly what: number; readonly at: number }
  | { readonly kind: "remote"; readonly what: number; readonly at: number; readonly n: number }
  | { readonly kind: "undo" | "redo"; readonly tab: number }
  | { readonly kind: "up" | "down" | "reconnect" | "outage" }
  | { readonly kind: "drop" | "crash"; readonly tab: number; readonly delivered: boolean }
  | { readonly kind: "handoff"; readonly tab: number; readonly what: number; readonly at: number };

const stepOf = (tabs: number): fc.Arbitrary<Step> =>
  fc.oneof(
    {
      weight: 6,
      arbitrary: fc.record({
        kind: fc.constant("edit" as const),
        tab: fc.nat(tabs - 1),
        what: fc.nat(3),
        at: fc.nat(9),
      }),
    },
    {
      weight: 3,
      arbitrary: fc.record({
        kind: fc.constant("remote" as const),
        what: fc.nat(3),
        at: fc.nat(9),
        n: fc.nat(3),
      }),
    },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constantFrom("undo" as const, "redo" as const),
        tab: fc.nat(tabs - 1),
      }),
    },
    { weight: 5, arbitrary: fc.record({ kind: fc.constant("up" as const) }) },
    { weight: 6, arbitrary: fc.record({ kind: fc.constant("down" as const) }) },
    {
      weight: 1,
      arbitrary: fc.record({ kind: fc.constantFrom("reconnect" as const, "outage" as const) }),
    },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constantFrom("drop" as const, "crash" as const),
        tab: fc.nat(tabs - 1),
        delivered: fc.boolean(),
      }),
    },
    {
      weight: tabs > 1 ? 2 : 0,
      arbitrary: fc.record({
        kind: fc.constant("handoff" as const),
        tab: fc.nat(tabs - 1),
        what: fc.nat(3),
        at: fc.nat(9),
      }),
    },
  );

/**
 * Runs `steps` against tabs `names` of one browser (one store, one set of locks and channels) and a room, then lets
 * everything settle and checks: the replica converged with the room, every edit a tab was told was saved reached the
 * room (or was reported dropped), only one socket was ever open, and after a crash each tab undoes only its own edits.
 */
const run = (steps: ReadonlyArray<Step>, names: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const { room, layer, take } = makeRoom([0, 1, 2, 3, 4].map((n) => fresh(400 + n)));
    const tabs = fakeTabs();
    const browser = Layer.mergeAll(ReplicaStore.memory, tabs.layer, layer);
    const context = yield* Layer.build(browser);
    const store = yield* Effect.provide(Effect.service(ReplicaStore), context);
    const dropped: Array<Dropped> = [];
    /** Lines of edits each tab was answered for, by tab. */
    const acked = new Map<string, Array<string>>(names.map((name) => [name, []]));
    const open = new Map<string, { scope: Scope.Closeable; connection: Connection }>();
    let counter = 0;

    const start = (name: string) =>
      Effect.gen(function* () {
        const scope = yield* Scope.make();
        const connection = yield* connect({ url: "ws://room/", scoreId: "s", tab: name }).pipe(
          Effect.provide(context),
          Scope.provide(scope),
        );

        expect(connection.tab).toBe(name);
        yield* connection.dropped.pipe(
          Stream.runForEach((each) => Effect.sync(() => void dropped.push(each))),
          Effect.forkIn(scope),
        );
        open.set(name, { scope, connection });
        yield* settle;
      });
    const stop = (name: string) =>
      Effect.gen(function* () {
        const tab = open.get(name);

        if (tab) {
          open.delete(name);
          yield* Scope.close(tab.scope, Exit.void);
        }
      });
    const saved = Effect.map(store.load("s"), Option.getOrUndefined);
    const deliver = (wire: Wire | undefined, direction: "up" | "down") => {
      if (wire === undefined) {
        return;
      }
      if (direction === "up") {
        const submit = wire.up.shift();

        if (submit) {
          take(wire, submit);
        }
      } else {
        const message = wire.down.shift();

        if (message) {
          Queue.offerUnsafe(wire.queue, { _tag: "Received", message });
        }
      }
    };
    /** Delivers every message both ways until none are left. */
    const drain = Effect.gen(function* () {
      for (let round = 0; round < 500; round++) {
        yield* settle;
        const wire = [...room.wires].find((each) => each.up.length + each.down.length > 0);

        if (wire === undefined) {
          return;
        }
        deliver(wire, wire.up.length > 0 ? "up" : "down");
      }
    });
    /** The op an edit of `what` at `at` makes on `measures`; its new lines are fresh. */
    const opOf = (
      measures: ReadonlyArray<string>,
      what: number,
      at: number,
      n: number,
    ): Op | undefined => {
      const length = measures.length;
      const lines = [fresh(counter++), fresh(counter++)].slice(0, n);
      const ops: Array<Op> = [
        {
          _tag: "ReplaceMeasures",
          from: at % Math.max(length, 1),
          count: Math.min(1, length),
          lines: lines.slice(0, 1),
        },
        { _tag: "ReplaceMeasures", from: at % (length + 1), count: 0, lines: lines.slice(0, 1) },
        {
          _tag: "ReplaceMeasures",
          from: at % Math.max(length, 1),
          count: Math.min(n === 1 ? 1 : n, length - (at % Math.max(length, 1))),
          lines: n === 1 ? [] : lines,
        },
        { _tag: "SetTuning", notes: counter % 2 === 0 ? STANDARD : ["D", "A", "D", "G", "B", "E"] },
      ];
      const op = ops[what];

      return op && length > 1 && (op._tag === "SetTuning" || op.count + op.lines.length > 0)
        ? op
        : undefined;
    };
    const editIn = (name: string, what: number, at: number) =>
      Effect.gen(function* () {
        const current = yield* saved;
        const tab = open.get(name);

        if (!current || current.state.seq < 0 || !tab) {
          return undefined;
        }
        const base = view(current.state);
        // Each tab's edits are one measure each: an edit, an insert, a delete, or a tuning.
        const op = opOf(base.measures, what, at, 1);

        if (!op) {
          return undefined;
        }

        return tab.connection.submit(base, [op]).pipe(
          Effect.andThen(() =>
            Effect.sync(() => {
              if (op._tag === "ReplaceMeasures") {
                acked.get(name)?.push(...op.lines);
              }
            }),
          ),
        );
      });

    for (const name of names) {
      yield* start(name);
    }
    for (const step of steps) {
      const name = "tab" in step ? names[step.tab % names.length] : undefined;

      switch (step.kind) {
        case "edit": {
          const made = name === undefined ? undefined : yield* editIn(name, step.what, step.at);

          if (made) {
            yield* made;
          }
          break;
        }
        case "remote": {
          const op = opOf(room.server.doc.measures, step.what, step.at, step.n % 3);

          if (op) {
            const accepted = accept(room.server, "other", {
              _tag: "Submit",
              id: `other-${counter++}`,
              base: room.server.seq,
              op,
            });

            room.server = accepted.server;
            if (accepted.broadcast) {
              for (const wire of room.wires) {
                wire.down.push(accepted.reply);
              }
            }
          }
          break;
        }
        case "undo":
        case "redo":
          if (name !== undefined) {
            yield* open.get(name)?.connection.undo(step.kind) ?? Effect.void;
          }
          break;
        case "up":
        case "down":
          deliver([...room.wires][0], step.kind);
          break;
        case "reconnect":
          dispatchEvent(new Event("online"));
          break;
        case "outage":
          room.reachable = !room.reachable;
          break;
        case "drop":
        case "crash":
          for (const wire of room.wires) {
            while (step.delivered && wire.up.length > 0) {
              deliver(wire, "up");
            }
            if (step.kind === "drop") {
              room.wires.delete(wire);
              Queue.endUnsafe(wire.queue);
            }
          }
          if (step.kind === "crash" && name !== undefined) {
            yield* stop(name);
            yield* start(name);
          }
          break;
        case "handoff": {
          // A follower edits, and the leader closes before it has heard of it: the next leader carries it out.
          let leader: string | undefined;

          for (const [each, tab] of open) {
            const status = yield* Stream.runHead(tab.connection.status);

            if (Option.isSome(status) && status.value.leader) {
              leader = each;
            }
          }
          // With three tabs, one that is not next in line: it sends its edit again to the next leader.
          const followers = [...open.keys()].filter((each) => each !== leader);
          const follower = followers[step.at % Math.max(followers.length, 1)];
          const made =
            follower === undefined ? undefined : yield* editIn(follower, step.what, step.at);
          // The leader closes before it reads the edit.
          if (made) {
            tabs.lose();
          }
          const fiber = made && (yield* Effect.forkChild(made));

          yield* settle;
          if (leader) {
            yield* stop(leader);
          }
          yield* settle;
          dispatchEvent(new Event("online"));
          yield* settle;
          if (fiber) {
            yield* Fiber.join(fiber);
          }
          if (leader) {
            yield* start(leader);
          }
          break;
        }
      }
      yield* settle;
      expect(room.most).toBeLessThanOrEqual(1);
    }

    // Back online, and every message delivered.
    room.reachable = true;
    for (let round = 0; round < 50; round++) {
      dispatchEvent(new Event("online"));
      yield* drain;
      const current = yield* saved;

      if (
        room.wires.size === 1 &&
        current?.state.pending.length === 0 &&
        current.state.seq === room.server.seq
      ) {
        break;
      }
    }
    const converged = yield* saved;

    expect(converged && view(converged.state)).toEqual(room.server.doc);
    expect(converged?.state.pending).toEqual([]);
    for (const [, lines] of acked) {
      for (const each of lines) {
        const made =
          room.server.log.some(
            ({ op }) => op._tag === "ReplaceMeasures" && op.lines.includes(each),
          ) || dropped.some(({ op }) => op._tag === "ReplaceMeasures" && op.lines.includes(each));

        expect(made).toBe(true);
      }
    }

    // Every tab crashes, and comes back: then undoes all it did, which leaves every measure it never wrote as it was.
    for (const name of open.keys()) {
      yield* stop(name);
    }
    for (const name of names) {
      yield* start(name);
    }
    yield* drain;
    for (const name of names) {
      const mine = new Set(acked.get(name));
      const before = room.server.doc.measures.filter((each) => !mine.has(each));

      for (let n = 0; n < 200 && ((yield* saved)?.state.tabs[name]?.undo.length ?? 0) > 0; n++) {
        yield* open.get(name)?.connection.undo("undo") ?? Effect.void;
        yield* drain;
      }
      expect(room.server.doc.measures.filter((each) => before.includes(each))).toEqual(before);
      const after = yield* saved;

      expect(after && view(after.state)).toEqual(room.server.doc);
    }
    for (const name of open.keys()) {
      yield* stop(name);
    }
    expect(room.most).toBeLessThanOrEqual(1);
  }).pipe(Effect.scoped);

describe("the replica", () => {
  test("edits, others' edits, undo, redo, crashes, drops and outages converge, and lose no saved edit", () =>
    fc.assert(
      fc.asyncProperty(fc.array(stepOf(1), { minLength: 10, maxLength: 50 }), (steps) =>
        Effect.runPromise(run(steps, ["me"])),
      ),
      { seed: 7, numRuns: 120 },
    ));

  test(
    "tabs share one socket; the lead passes on mid-stream and nothing is lost",
    () =>
      fc.assert(
        fc.asyncProperty(fc.array(stepOf(3), { minLength: 10, maxLength: 50 }), (steps) =>
          Effect.runPromise(run(steps, ["a", "b", "c"]).pipe(Effect.timeout("1 second"))),
        ),
        { seed: 11, numRuns: 120 },
      ),
    60_000,
  );
});
