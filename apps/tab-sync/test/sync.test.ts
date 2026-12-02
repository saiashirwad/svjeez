import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { initial, local, next, receive, view } from "../src/client.ts";
import type { State } from "../src/client.ts";
import { accept, apply } from "../src/core.ts";
import type { Doc, Op, ServerState } from "../src/core.ts";
import type { ServerMessage, Submit } from "../src/protocol.ts";
import { STANDARD, doc, line } from "./helpers.ts";

const TUNINGS = [STANDARD, ["D", "A", "G", "D", "A", "D"], ["G2", "D2", "A1", "E1"]];

interface Peer {
  readonly id: string;
  state: State;
  connected: boolean;
  up: Array<typeof Submit.Type>;
  down: Array<ServerMessage>;
}

/** What a user does, or the network: numbers are picked from what exists when it runs. */
type Step =
  | {
      readonly kind: "edit";
      readonly peer: number;
      readonly what: number;
      readonly at: number;
      readonly n: number;
    }
  | { readonly kind: "up" | "down" | "connect"; readonly peer: number }
  | { readonly kind: "disconnect"; readonly peer: number; readonly delivered: boolean };

const stepOf: fc.Arbitrary<Step> = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      kind: fc.constant("edit" as const),
      peer: fc.nat(2),
      what: fc.nat(3),
      at: fc.nat(8),
      n: fc.nat(5),
    }),
  },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("up" as const), peer: fc.nat(2) }) },
  { weight: 6, arbitrary: fc.record({ kind: fc.constant("down" as const), peer: fc.nat(2) }) },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant("disconnect" as const),
      peer: fc.nat(2),
      delivered: fc.boolean(),
    }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("connect" as const), peer: fc.nat(2) }) },
);

/**
 * How a reconnect catches up, as the room does it: "replay" sends the ops the peer missed, then the Snapshot;
 * "snapshot" sends the Snapshot alone, as when the peer is too far behind.
 */
type Mode = "replay" | "snapshot";

const simulate = (peerCount: number, steps: ReadonlyArray<Step>, mode: Mode = "replay") => {
  let server: ServerState = { doc: doc([line(1), line(2), line(3)]), seq: 0, log: [] };
  const first = server.doc;
  const peers: Array<Peer> = Array.from({ length: peerCount }, (_, n) => ({
    id: `c${n}`,
    state: receive(initial(), { _tag: "Snapshot", seq: 0, doc: server.doc }).state,
    connected: true,
    up: [],
    down: [],
  }));
  const made = new Set<string>();
  const reported = new Set<string>();
  let counter = 0;

  /** Sends the next pending edit if the connection is up, as the client does after every change. */
  const flush = (peer: Peer) => {
    if (peer.connected) {
      const sending = next(peer.state);

      peer.state = sending.state;
      if (sending.submit) {
        peer.up.push(sending.submit);
      }
    }
  };

  const connect = (peer: Peer) => {
    const since = peer.state.seq;

    peer.connected = true;
    peer.down = [
      ...(mode === "replay"
        ? server.log
            .filter((entry) => entry.seq > since)
            .map(({ seq, id, client, op }): ServerMessage => ({
              _tag: "Applied",
              seq,
              id,
              client,
              op,
            }))
        : []),
      { _tag: "Snapshot", seq: server.seq, doc: server.doc },
    ];
  };

  const deliverUp = (peer: Peer) => {
    const submit = peer.up.shift();

    if (!submit) {
      return;
    }
    const accepted = accept(server, peer.id, submit);

    server = accepted.server;
    for (const other of peers) {
      if (other.connected && (accepted.broadcast || other === peer)) {
        other.down.push(accepted.reply);
      }
    }
  };

  const deliverDown = (peer: Peer) => {
    const message = peer.down.shift();

    if (!message) {
      return;
    }
    const received = receive(peer.state, message);

    peer.state = received.state;
    for (const { id } of received.dropped) {
      reported.add(id);
    }
    flush(peer);
  };

  const edit = (peer: Peer, step: Extract<Step, { kind: "edit" }>) => {
    const length = view(peer.state).measures.length;
    const at = step.at % (length + 1);
    const lines = Array.from({ length: (step.n % 2) + 1 }, (_, i) =>
      line(step.n + i, (step.at % 4) + 1),
    );
    const ops: Array<Op> = [
      { _tag: "ReplaceMeasures", from: at, count: 0, lines },
      {
        _tag: "ReplaceMeasures",
        from: Math.min(at, Math.max(length - 1, 0)),
        count: Math.min(1, length),
        lines: lines.slice(0, 1),
      },
      {
        _tag: "ReplaceMeasures",
        from: Math.min(at, length),
        count: Math.min(step.n % 3, length - Math.min(at, length)),
        lines: [],
      },
      { _tag: "SetTuning", notes: TUNINGS[step.n % TUNINGS.length] ?? STANDARD },
    ];
    const op = ops[step.what];

    // An edit the user could not make, because it does not apply to what they see, is not made.
    if (op && apply(view(peer.state), op).ok) {
      const id = `op${counter++}`;

      made.add(id);
      peer.state = local(peer.state, "t", id, op);
      flush(peer);
    }
  };

  for (const step of steps) {
    const peer = peers[step.peer % peers.length];

    if (!peer) {
      continue;
    }

    if (step.kind === "edit") {
      edit(peer, step);
    } else if (step.kind === "up") {
      deliverUp(peer);
    } else if (step.kind === "down") {
      deliverDown(peer);
    } else if (step.kind === "connect") {
      if (!peer.connected) {
        connect(peer);
      }
    } else if (peer.connected) {
      if (step.kind === "disconnect" && step.delivered) {
        while (peer.up.length > 0) {
          deliverUp(peer);
        }
      }
      peer.connected = false;
      peer.up = [];
      peer.down = [];
    }
  }
  // Everyone comes back and the network drains.
  for (const peer of peers) {
    if (!peer.connected) {
      connect(peer);
    }
  }
  for (
    let rounds = 0;
    rounds < 1000 && peers.some((p) => p.up.length + p.down.length > 0);
    rounds++
  ) {
    for (const peer of peers) {
      deliverUp(peer);
      deliverDown(peer);
    }
  }
  return { server, first, peers, made, reported };
};

describe("convergence", () => {
  test("every client ends on the server's doc, and no edit is lost unreported", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 3 }),
        fc.array(stepOf, { maxLength: 80 }),
        fc.constantFrom<Mode>("replay", "snapshot"),
        (count, steps, mode) => {
          const { server, first, peers, made, reported } = simulate(count, steps, mode);

          for (const peer of peers) {
            expect(peer.state.pending).toEqual([]);
            expect(peer.state.confirmed).toEqual(server.doc);
            expect(view(peer.state)).toEqual(server.doc);
            expect(peer.state.seq).toBe(server.seq);
          }
          // The log, replayed from the start, is the doc.
          let replayed: Doc = first;

          for (const entry of server.log) {
            const result = apply(replayed, entry.op);

            expect(result.ok).toBe(true);
            if (result.ok) {
              replayed = result.doc;
            }
          }
          expect(replayed).toEqual(server.doc);
          expect(server.log.map((entry) => entry.seq)).toEqual(server.log.map((_, i) => i + 1));

          const logged = new Set(server.log.map((entry) => entry.id));

          for (const id of made) {
            expect(logged.has(id) || reported.has(id)).toBe(true);
          }
        },
      ),
      { seed: 42, numRuns: 800 },
    );
  });

  test("two clients editing one measure: the later in the log wins", () => {
    const { server, peers } = simulate(2, [
      { kind: "edit", peer: 0, what: 1, at: 1, n: 1 },
      { kind: "edit", peer: 1, what: 1, at: 1, n: 2 },
      { kind: "up", peer: 0 },
      { kind: "up", peer: 1 },
    ]);

    expect(server.log).toHaveLength(2);
    expect(server.doc.measures).toHaveLength(3);
    expect(
      peers.every((peer) => view(peer.state).measures.join() === server.doc.measures.join()),
    ).toBe(true);
  });

  test("an edit made offline is kept and sent after the reconnect", () => {
    const { server, made } = simulate(2, [
      { kind: "disconnect", peer: 0, delivered: false },
      { kind: "edit", peer: 0, what: 0, at: 0, n: 4 },
      { kind: "edit", peer: 1, what: 0, at: 3, n: 5 },
      { kind: "connect", peer: 0 },
    ]);

    expect(made.size).toBe(2);
    expect(server.log).toHaveLength(2);
    expect(server.doc.measures).toHaveLength(6);
  });

  test.each<Mode>(["replay", "snapshot"])(
    "an edit made offline lands on the measure it was made on, though others inserted before it (%s)",
    (mode) => {
      const { server } = simulate(
        2,
        [
          { kind: "disconnect", peer: 0, delivered: false },
          // Peer 0 replaces its third measure, line(3), offline.
          { kind: "edit", peer: 0, what: 1, at: 2, n: 4 },
          // Peer 1 inserts a measure at the start, and the server takes it.
          { kind: "edit", peer: 1, what: 0, at: 0, n: 5 },
          { kind: "up", peer: 1 },
          { kind: "connect", peer: 0 },
        ],
        mode,
      );

      expect(server.doc.measures).toEqual([line(5, 1), line(6, 1), line(1), line(2), line(4, 3)]);
    },
  );

  test.each<Mode>(["replay", "snapshot"])(
    "an edit the server took before the drop, its answer lost, is not made twice (%s)",
    (mode) => {
      const { server, peers } = simulate(
        2,
        [
          // Peer 0 inserts at the end; it reaches the server, the Applied does not reach peer 0.
          { kind: "edit", peer: 0, what: 0, at: 3, n: 4 },
          { kind: "disconnect", peer: 0, delivered: true },
          { kind: "edit", peer: 1, what: 0, at: 0, n: 5 },
          { kind: "up", peer: 1 },
          { kind: "connect", peer: 0 },
        ],
        mode,
      );

      expect(server.doc.measures).toEqual([
        line(5, 1),
        line(6, 1),
        line(1),
        line(2),
        line(3),
        line(4, 4),
      ]);
      expect(peers.map((peer) => view(peer.state))).toEqual([server.doc, server.doc]);
    },
  );
});
