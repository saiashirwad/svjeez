// Run against `bun run dev`: `bun test/smoke.ts [http://localhost:1337]`. Exits non-zero on the first failed check.
import { Schema } from "effect";
import { deepStrictEqual, rejects, strictEqual } from "node:assert";
import { Doc } from "../src/core.ts";
import type { Op } from "../src/core.ts";
import { DocAt, History } from "../src/history.ts";
import { ServerMessage } from "../src/protocol.ts";
import { guest, openSocket } from "./session.ts";

const base = process.argv[2] ?? "http://localhost:1337";
const session = await guest(base);
// The scores below are the guest's own: the worker answers nobody else.
const fetch = session.fetch;
const score = await session.create("smoke");
const say = (line: string) => Bun.write(Bun.stdout, `${line}\n`);
const parse = Schema.decodeUnknownSync(Schema.fromJsonString(ServerMessage));

/** A client socket whose messages queue up so a check can wait for the next one. */
const connect = async (client: string, id = score) => {
  const socket = openSocket(
    `${base.replace("http", "ws")}/scores/${id}/ws?client=${client}`,
    session.headers,
  );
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
    send: (text: string) => socket.send(text),
    closed: new Promise<number>((resolve) => {
      socket.addEventListener("close", (event) => resolve(event.code));
    }),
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

const sendPost = async (id: string, path: string, body: string) =>
  fetch(`${base}/scores/${id}${path}`, { method: "POST", body });
const submitBody = (id: string, baseSeq: number, op: Op) =>
  JSON.stringify({ _tag: "Submit", id, base: baseSeq, op });
const rest = `${base}/scores`;
const getJson = async <A>(path: string, schema: Schema.Decoder<A>) =>
  Schema.decodeUnknownSync(schema)(await (await fetch(`${rest}/${path}`)).json());
const Backups = Schema.Struct({ backups: Schema.Array(Schema.Struct({ key: Schema.String })) });
const Saved = Schema.Struct({ id: Schema.String, seq: Schema.Int, doc: Doc });

// --- history, time travel, restore, export ---
const history = await getJson(`${score}/history?limit=2`, History);
deepStrictEqual(
  history.entries.map((entry) => [entry.seq, entry.id, entry.client]),
  [
    [3, "p1", "http"],
    [2, "b1", "b"],
  ],
);
strictEqual(history.next, 2);
const older = await getJson(`${score}/history?before=2`, History);
deepStrictEqual(
  older.entries.map((entry) => entry.seq),
  [1],
);
strictEqual(older.next, null);
await say("ok  GET /history pages the log newest first");

const then = await getJson(`${score}/at/1`, DocAt);
deepStrictEqual(then, {
  seq: 1,
  doc: { measures: ["q 3/3 |", "q r |"], tuning: ["E", "B", "G", "D", "A", "E"] },
});
strictEqual((await fetch(`${rest}/${score}/at/99`)).status, 404);
await say("ok  GET /at/:seq replays the doc as it was");

const restored = await sendPost(score, "/restore?client=me", JSON.stringify({ seq: 1 }));
strictEqual(restored.status, 200);
deepStrictEqual(await restored.json(), { seq: 4, restoredFrom: 1, applied: 1 });
const restoredApplied = await a.next();
strictEqual(restoredApplied?._tag, "Applied");
if (restoredApplied?._tag === "Applied") {
  strictEqual(restoredApplied.seq, 4);
  strictEqual(restoredApplied.client, "me");
}
deepStrictEqual(await (await fetch(`${rest}/${score}`)).json(), {
  seq: 4,
  doc: { measures: ["q 3/3 |", "q r |"], tuning: ["E", "B", "G", "D", "A", "E"] },
});
deepStrictEqual(await (await fetch(`${rest}/${score}/at/3`)).json(), {
  seq: 3,
  doc: { measures: ["q 3/3 |", "q 5/2 |", "q 2/4 |"], tuning: ["E", "B", "G", "D", "A", "E"] },
});
const noop = await sendPost(score, "/restore", JSON.stringify({ seq: 4 }));
deepStrictEqual(await noop.json(), { seq: 4, restoredFrom: 4, applied: 0 });
strictEqual((await sendPost(score, "/restore", JSON.stringify({ seq: 40 }))).status, 422);
await say("ok  POST /restore appended an op, broadcast it, and kept the old history");

const exported = await fetch(`${rest}/${score}/export`);
strictEqual(exported.headers.get("content-type"), "text/plain; charset=utf-8");
strictEqual(await exported.text(), `# ${score} at seq 4\n# tuning: E B G D A E\nq 3/3 |\nq r |\n`);
await say("ok  GET /export is tab text with the tuning in a comment");

// --- backups to R2 ---
const deadline = Date.now() + 10_000;
let listed = Schema.decodeUnknownSync(Backups)({ backups: [] });
while (listed.backups.length === 0 && Date.now() < deadline) {
  await Bun.sleep(300);
  listed = await getJson(`${score}/backups`, Backups);
}
strictEqual(listed.backups.length > 0, true);
const key = listed.backups[0]?.key ?? "";
strictEqual(key.startsWith(`scores/${score}/`), true);
const saved = await getJson(`${score}/backups/${key.split("/")[2]?.split(".")[0]}`, Saved);
strictEqual(saved.id, score);
strictEqual(`scores/${score}/${saved.seq}.json`, key);
await say(`ok  the alarm wrote ${key} to R2 (seq ${saved.seq})`);

// --- limits ---
const big = await sendPost(score, "/ops", "x".repeat(70_000));
strictEqual(big.status, 413);
await say("ok  a POST over 64 KB got 413");

const tooBig = await connect("big");
await tooBig.next();
tooBig.send(JSON.stringify({ pad: "x".repeat(70_000) }));
strictEqual(await tooBig.closed, 1009);
await say("ok  a WebSocket message over 64 KB closed the socket with 1009");

const limited = await session.create("limits");
const manyMeasures = await sendPost(
  limited,
  "/ops",
  submitBody("m", 0, {
    _tag: "ReplaceMeasures",
    from: 0,
    count: 0,
    lines: Array(2000).fill("q r |"),
  }),
);
strictEqual(manyMeasures.status, 422);
const manyReason = parse(await manyMeasures.text());
strictEqual(manyReason._tag, "Rejected");
if (manyReason._tag === "Rejected") {
  strictEqual(manyReason.reason.includes("2000 measures"), true);
  await say(`ok  2001 measures were Rejected: ${manyReason.reason}`);
}
const longLine = `q ${"5/3 ".repeat(600)}|`;
const longReply = parse(
  await (await sendPost(limited, "/ops", submitBody("l", 0, insert(0, longLine)))).text(),
);
strictEqual(longReply._tag, "Rejected");
if (longReply._tag === "Rejected") {
  strictEqual(longReply.reason.includes("2048"), true);
  await say(`ok  a 2 KB+ measure line was Rejected: ${longReply.reason}`);
}
const strings = ["E", "A", "D", "G", "B", "E", "E", "A", "D", "G", "B", "E", "E"];
const tuningReply = parse(
  await (
    await sendPost(limited, "/ops", submitBody("t", 0, { _tag: "SetTuning", notes: strings }))
  ).text(),
);
strictEqual(tuningReply._tag, "Rejected");
if (tuningReply._tag === "Rejected") {
  await say(`ok  a 13-string tuning was Rejected: ${tuningReply.reason}`);
}

const flood = await connect("flood", limited);
await flood.next();
for (let i = 0; i < 60; i++) {
  flood.submit(`f${i}`, 0, { _tag: "ReplaceMeasures", from: 99, count: 0, lines: ["q r |"] });
}
const answers: Array<string> = [];
for (let i = 0; i < 60; i++) {
  const reply = await flood.next();
  answers.push(reply?._tag === "Rejected" ? reply.reason : "?");
}
const throttled = answers.filter((reason) => reason.startsWith("rate limit"));
strictEqual(throttled.length >= 15 && throttled.length <= 20, true);
await say(`ok  60 ops in a burst: ${throttled.length} hit the rate limit (burst 40 plus refill)`);

const crowd = await session.create("crowd");
const sockets = await Promise.all(Array.from({ length: 32 }, (_, i) => connect(`c${i}`, crowd)));
await Promise.all(sockets.map((socket) => socket.next()));
await rejects(connect("c32", crowd));
for (const socket of sockets) {
  socket.close();
}
await say("ok  the 33rd socket on a score was refused");

// --- snapshots: replaying history reads from the nearest snapshot ---
const long = await session.create("long");
const writer = await connect("w", long);
await writer.next();
let expected = ["q r |"];
const seen: Array<Array<string>> = [expected];
for (let n = 1; n <= 205; n++) {
  const line = `q ${n % 20}/${(n % 6) + 1} |`;
  writer.submit(`w${n}`, n - 1, insert(0, line));
  const got = await writer.next().catch((error: unknown) => `n=${n} ${String(error)}`);
  strictEqual(typeof got === "object" && got._tag, "Applied", JSON.stringify(got));
  expected = expected.toSpliced(0, 0, line);
  seen.push(expected);
  await Bun.sleep(55);
}
for (const seq of [0, 1, 150, 199, 200, 201, 205]) {
  deepStrictEqual((await getJson(`${long}/at/${seq}`, DocAt)).doc.measures, seen[seq]);
}
const longHead = await fetch(`${rest}/${long}`);
strictEqual(longHead.headers.get("x-room-snapshots"), "1");
const page = await getJson(`${long}/history?limit=200&before=206`, History);
strictEqual(page.entries.length, 200);
strictEqual(page.next, 6);
await say(
  "ok  205 ops: /at/:seq matches a local replay at 0, 1, 150, 199, 200, 201, 205; one snapshot at 200",
);

a.close();
b.close();
writer.close();
flood.close();
await say("all checks passed");
