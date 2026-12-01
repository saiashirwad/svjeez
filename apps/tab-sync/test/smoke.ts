// Run against `bun run dev`: `bun test/smoke.ts [http://localhost:1337]`. Exits non-zero on the first failed check.
import { Schema } from "effect";
import { deepStrictEqual, strictEqual } from "node:assert";
import type { Op } from "../src/core.ts";
import { ServerMessage } from "../src/protocol.ts";

const base = process.argv[2] ?? "http://localhost:1337";
const score = `smoke-${crypto.randomUUID()}`;
const say = (line: string) => Bun.write(Bun.stdout, `${line}\n`);
const parse = Schema.decodeUnknownSync(Schema.fromJsonString(ServerMessage));

/** A client socket whose messages queue up so a check can wait for the next one. */
const connect = async (client: string) => {
  const socket = new WebSocket(`${base.replace("http", "ws")}/scores/${score}/ws?client=${client}`);
  const inbox: Array<ServerMessage> = [];
  socket.addEventListener("message", (event) => {
    inbox.push(parse(String(event.data)));
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });
  return {
    next: async () => {
      const deadline = Date.now() + 5000;
      while (inbox.length === 0) {
        if (Date.now() > deadline) {
          throw new Error(`${client}: no message in 5s`);
        }
        await Bun.sleep(20);
      }
      return inbox.shift();
    },
    submit: (id: string, baseSeq: number, op: Op) =>
      socket.send(JSON.stringify({ _tag: "Submit", id, base: baseSeq, op })),
    close: () => socket.close(),
    pending: () => inbox.length,
  };
};

const insert = (from: number, line: string): Op => ({
  _tag: "ReplaceMeasures",
  from,
  count: 0,
  lines: [line],
});

const a = await connect("a");
const b = await connect("b");
const snapA = await a.next();
const snapB = await b.next();
strictEqual(snapA?._tag, "Snapshot");
deepStrictEqual(snapA, snapB);
if (snapA?._tag === "Snapshot") {
  deepStrictEqual(snapA.doc, { measures: ["q r |"], tuning: ["E", "B", "G", "D", "A", "E"] });
}
await say("ok  both clients got the Snapshot");

a.submit("a1", 0, insert(0, "q 3/3 |"));
const appliedA = await a.next();
deepStrictEqual(appliedA, await b.next());
strictEqual(appliedA?._tag, "Applied");
if (appliedA?._tag === "Applied") {
  strictEqual(appliedA.seq, 1);
  strictEqual(appliedA.client, "a");
}
await say("ok  a Submit from a was Applied to both");

// b still thinks the doc is at seq 0: its edit of measure 0 must follow a's new first measure, so it shifts to 1.
b.submit("b1", 0, { _tag: "ReplaceMeasures", from: 0, count: 1, lines: ["q 5/2 |"] });
const stale = await b.next();
strictEqual(stale?._tag, "Applied");
if (stale?._tag === "Applied" && stale.op._tag === "ReplaceMeasures") {
  strictEqual(stale.seq, 2);
  strictEqual(stale.op.from, 1);
  await say(`ok  a stale-base Submit was transformed (applied as from=${stale.op.from})`);
}
await a.next();

b.submit("bad", 2, { _tag: "ReplaceMeasures", from: 99, count: 0, lines: ["q 1/1 |"] });
const bad = await b.next();
strictEqual(bad?._tag, "Rejected");
if (bad?._tag === "Rejected") {
  strictEqual(bad.id, "bad");
  await say(`ok  an out-of-range op was Rejected: ${bad.reason}`);
}

b.submit("junk", 2, insert(0, "not a tab measure"));
const junk = await b.next();
strictEqual(junk?._tag, "Rejected");
if (junk?._tag === "Rejected") {
  await say(`ok  an unparsable measure was Rejected: ${junk.reason}`);
}

b.submit("a1", 0, insert(0, "q 3/3 |"));
const again = await b.next();
strictEqual(again?._tag, "Applied");
if (again?._tag === "Applied") {
  strictEqual(again.seq, 1);
  strictEqual(again.client, "a");
}
await Bun.sleep(200);
strictEqual(a.pending(), 0);
await say("ok  a resent id is answered from the log, to the sender only");

const post = await fetch(`${base}/scores/${score}/ops`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: "http://localhost:5192" },
  body: JSON.stringify({ _tag: "Submit", id: "p1", base: 2, op: insert(2, "q 2/4 |") }),
});
strictEqual(post.status, 200);
strictEqual(post.headers.get("access-control-allow-origin"), "http://localhost:5192");
const posted = parse(await post.text());
strictEqual(posted._tag, "Applied");
if (posted._tag === "Applied") {
  strictEqual(posted.seq, 3);
}
deepStrictEqual(await a.next(), posted);
await say("ok  POST /ops was Applied and broadcast to the sockets");

const badPost = await fetch(`${base}/scores/${score}/ops`, { method: "POST", body: "{}" });
strictEqual(badPost.status, 422);
strictEqual(parse(await badPost.text())._tag, "Rejected");
await say("ok  POST /ops with a bad body was Rejected");

const got = await fetch(`${base}/scores/${score}`);
deepStrictEqual(await got.json(), {
  seq: 3,
  doc: { measures: ["q 3/3 |", "q 5/2 |", "q 2/4 |"], tuning: ["E", "B", "G", "D", "A", "E"] },
});
await say("ok  GET /scores/:id returns the doc and seq");

const preflight = await fetch(`${base}/scores/${score}`, {
  method: "OPTIONS",
  headers: { origin: "http://localhost:5192" },
});
strictEqual(preflight.status, 204);
const foreign = await fetch(`${base}/scores/${score}`, {
  headers: { origin: "https://evil.example" },
});
strictEqual(foreign.headers.get("access-control-allow-origin"), null);
await say("ok  CORS allows localhost only");

a.close();
b.close();
await say("all checks passed");
