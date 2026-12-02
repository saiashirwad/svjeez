import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { initial, local, next, receive, undoOrRedo, view } from "../src/client.ts";
import type { State } from "../src/client.ts";
import { accept } from "../src/core.ts";
import type { Op, ServerState } from "../src/core.ts";
import type { ServerMessage, Submit } from "../src/protocol.ts";
import { STANDARD, doc, line } from "./helpers.ts";

/** Measure `n`, different for every n below 576, so a measure is known by its text. */
const fresh = (n: number) => `q ${n % 24}/2 ${Math.floor(n / 24) % 24}/4 |`;

interface Peer {
  readonly id: string;
  state: State;
  up: Array<typeof Submit.Type>;
  down: Array<ServerMessage>;
}

/** A server and peers over in-order queues, as ./sync.test.ts runs them, without the drops. */
const network = (measures: ReadonlyArray<string>, count: number) => {
  let server: ServerState = { doc: doc(measures), seq: 0, log: [] };
  const peers: Array<Peer> = Array.from({ length: count }, (_, n) => ({
    id: `c${n}`,
    state: receive(initial(), { _tag: "Snapshot", seq: 0, doc: server.doc }).state,
    up: [],
    down: [],
  }));
  const flush = (peer: Peer) => {
    const sending = next(peer.state);

    peer.state = sending.state;
    if (sending.submit) {
      peer.up.push(sending.submit);
    }
  };
  const up = (peer: Peer) => {
    const submit = peer.up.shift();

    if (submit) {
      const accepted = accept(server, peer.id, submit);

      server = accepted.server;
      for (const other of peers) {
        if (accepted.broadcast || other === peer) {
          other.down.push(accepted.reply);
        }
      }
    }
  };
  const down = (peer: Peer) => {
    const message = peer.down.shift();

    if (message) {
      peer.state = receive(peer.state, message).state;
      flush(peer);
    }
  };
  const drain = () => {
    while (peers.some((peer) => peer.up.length + peer.down.length > 0)) {
      for (const peer of peers) {
        up(peer);
        down(peer);
      }
    }
  };

  return { peers, flush, up, down, drain, server: () => server };
};

describe("selective undo", () => {
  const start = [fresh(500), fresh(501), fresh(502)];

  test("undo takes back my edit to m1 and keeps theirs to m2", () => {
    const net = network(start, 2);
    const [a, b] = net.peers;

    if (!a || !b) {
      throw new Error("two peers");
    }

    a.state = local(a.state, "t", "a1", {
      _tag: "ReplaceMeasures",
      from: 0,
      count: 1,
      lines: [fresh(1)],
    });
    net.flush(a);
    b.state = local(b.state, "t", "b1", {
      _tag: "ReplaceMeasures",
      from: 1,
      count: 1,
      lines: [fresh(2)],
    });
    net.flush(b);
    net.drain();
    const undone = undoOrRedo(a.state, "t", "undo", "u");

    expect(undone).toMatchObject({ done: true, skipped: 0 });
    a.state = undone.state;
    net.flush(a);
    net.drain();
    expect(net.server().doc.measures).toEqual([fresh(500), fresh(2), fresh(502)]);
    expect(view(b.state).measures).toEqual([fresh(500), fresh(2), fresh(502)]);

    const redone = undoOrRedo(a.state, "t", "redo", "r");

    expect(redone.done).toBe(true);
    a.state = redone.state;
    net.flush(a);
    net.drain();
    expect(net.server().doc.measures).toEqual([fresh(1), fresh(2), fresh(502)]);
  });

  test("a step someone else changed since is passed over", () => {
    const net = network(start, 2);
    const [a, b] = net.peers;

    if (!a || !b) {
      throw new Error("two peers");
    }

    a.state = local(a.state, "t", "a1", {
      _tag: "ReplaceMeasures",
      from: 2,
      count: 1,
      lines: [fresh(3)],
    });
    a.state = local(a.state, "t", "a2", {
      _tag: "ReplaceMeasures",
      from: 0,
      count: 1,
      lines: [fresh(1)],
    });
    net.flush(a);
    net.drain();
    b.state = local(b.state, "t", "b1", {
      _tag: "ReplaceMeasures",
      from: 0,
      count: 1,
      lines: [fresh(2)],
    });
    b.state = local(b.state, "t", "b2", {
      _tag: "SetTuning",
      notes: ["D", "A", "D", "G", "B", "E"],
    });
    net.flush(b);
    net.drain();
    const undone = undoOrRedo(a.state, "t", "undo", "u");

    // m1 is B's now: that step goes, and the one before it, m3, comes back.
    expect(undone).toMatchObject({ done: true, skipped: 1 });
    expect(view(undone.state).measures).toEqual([fresh(2), fresh(501), fresh(502)]);
    expect(undoOrRedo(undone.state, "t", "undo", "v")).toMatchObject({ done: false, skipped: 0 });
  });

  test("keystrokes of one group undo as one op; another group is another step", () => {
    let state = receive(initial(), {
      _tag: "Snapshot",
      seq: 0,
      doc: doc([line(1), line(2)]),
    }).state;

    for (const fret of [3, 4, 5]) {
      state = local(
        state,
        "t",
        `k${fret}`,
        { _tag: "ReplaceMeasures", from: 1, count: 1, lines: [line(fret)] },
        7,
      );
    }
    state = local(
      state,
      "t",
      "k6",
      { _tag: "ReplaceMeasures", from: 1, count: 1, lines: [line(6)] },
      8,
    );
    expect((state.tabs.t?.undo ?? []).map(({ ops }) => ops.length)).toEqual([1, 1]);
    const once = undoOrRedo(state, "t", "undo", "u").state;

    expect(view(once).measures).toEqual([line(1), line(5)]);
    expect(view(undoOrRedo(once, "t", "undo", "v").state).measures).toEqual([line(1), line(2)]);
  });

  test("a tuning goes back to the one before it", () => {
    let state = receive(initial(), { _tag: "Snapshot", seq: 0, doc: doc([line(1)]) }).state;

    state = local(state, "t", "t", { _tag: "SetTuning", notes: ["D", "A", "D", "G", "B", "E"] });
    expect(view(undoOrRedo(state, "t", "undo", "u").state).tuning).toEqual(STANDARD);
  });

  test("two tabs of one client each undo only their own edits, and redo their own", () => {
    let state = receive(initial(), {
      _tag: "Snapshot",
      seq: 0,
      doc: doc([line(1), line(2), line(3)]),
    }).state;

    state = local(state, "a", "a1", {
      _tag: "ReplaceMeasures",
      from: 0,
      count: 1,
      lines: [line(4)],
    });
    state = local(state, "b", "b1", {
      _tag: "ReplaceMeasures",
      from: 0,
      count: 0,
      lines: [line(5)],
    });
    state = local(state, "a", "a2", {
      _tag: "ReplaceMeasures",
      from: 3,
      count: 1,
      lines: [line(6)],
    });
    expect(view(state).measures).toEqual([line(5), line(4), line(2), line(6)]);
    // B undoes its insert, though A edited after it; A's edits stay.
    const b = undoOrRedo(state, "b", "undo", "u");

    expect(b.done).toBe(true);
    expect(view(b.state).measures).toEqual([line(4), line(2), line(6)]);
    expect(b.state.pending.at(-1)?.tab).toBe("b");
    // A's steps were rebased over B's undo: A takes back its own two, last first.
    const a = undoOrRedo(undoOrRedo(b.state, "a", "undo", "v").state, "a", "undo", "w");

    expect(view(a.state).measures).toEqual([line(1), line(2), line(3)]);
    expect(undoOrRedo(a.state, "b", "undo", "x").done).toBe(false);
    expect(view(undoOrRedo(a.state, "b", "redo", "y").state).measures).toEqual([
      line(5),
      line(1),
      line(2),
      line(3),
    ]);
    // Each counts its own requests.
    expect([a.state.tabs.a?.made, a.state.tabs.b?.made]).toEqual([2, 1]);
  });

  /** What a user does: an edit by `peer` (0 is me), or the network moving one message. */
  const stepOf = fc.oneof(
    fc.record({
      kind: fc.constant("edit" as const),
      peer: fc.nat(2),
      what: fc.nat(3),
      at: fc.nat(9),
      n: fc.nat(3),
    }),
    fc.record({ kind: fc.constantFrom("up" as const, "down" as const), peer: fc.nat(2) }),
  );

  test("undoing all my ops leaves every measure I never touched as the others left it", () => {
    fc.assert(
      fc.property(
        fc.array(stepOf, { minLength: 20, maxLength: 60 }),
        fc.boolean(),
        (steps, settle) => {
          const net = network(
            [0, 1, 2, 3, 4].map((n) => fresh(400 + n)),
            3,
          );
          const me = net.peers[0];

          if (!me) {
            throw new Error("no peer");
          }
          const mine = new Set<string>();
          let counter = 0;

          for (const step of steps) {
            const peer = net.peers[step.peer];

            if (!peer) {
              continue;
            }

            if (step.kind !== "edit") {
              (step.kind === "up" ? net.up : net.down)(peer);
            } else {
              const length = view(peer.state).measures.length;
              const at = step.at % Math.max(length, 1);
              const lines = [fresh(counter++), fresh(counter++)].slice(
                0,
                peer === me ? 1 : step.n % 3,
              );
              // Mine are one measure each: an edit, an insert, a delete. Others' span up to three measures, or tune.
              const ops: Array<Op> = [
                {
                  _tag: "ReplaceMeasures",
                  from: at,
                  count: Math.min(1, length),
                  lines: lines.slice(0, 1),
                },
                {
                  _tag: "ReplaceMeasures",
                  from: step.at % (length + 1),
                  count: 0,
                  lines: lines.slice(0, 1),
                },
                {
                  _tag: "ReplaceMeasures",
                  from: at,
                  count: Math.min(peer === me ? 1 : step.n, length - at),
                  lines: peer === me ? [] : lines,
                },
                {
                  _tag: "SetTuning",
                  notes: step.n % 2 === 0 ? STANDARD : ["D", "A", "D", "G", "B", "E"],
                },
              ];
              const op = ops[step.what];

              if (op && (op._tag === "SetTuning" || op.count + op.lines.length > 0) && length > 1) {
                if (peer === me && op._tag === "ReplaceMeasures") {
                  op.lines.forEach((each) => mine.add(each));
                }
                peer.state = local(peer.state, "t", `op${counter++}`, op);
                net.flush(peer);
              }
            }
          }
          net.drain();
          const before = net.server().doc.measures.filter((each) => !mine.has(each));
          let undone = 0;

          while ((me.state.tabs.t?.undo.length ?? 0) > 0) {
            me.state = undoOrRedo(me.state, "t", "undo", `u${undone++}`).state;
            net.flush(me);
            if (settle) {
              net.drain();
            }
          }
          net.drain();
          const after = net.server().doc;

          expect(after.measures.filter((each) => before.includes(each))).toEqual(before);
          for (const peer of net.peers) {
            expect(view(peer.state)).toEqual(after);
          }
        },
      ),
      { seed: 3, numRuns: 400 },
    );
  });
});
