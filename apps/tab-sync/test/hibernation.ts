// Run against `bun run dev`: `bun test/hibernation.ts [http://localhost:1337] [--idle]`.
// Proves the score, its seq and a half-sent op survive the Durable Object being rebuilt from SQLite.
// Eviction is simulated with POST /scores/:id/evict (state.abort, local worker only); --idle also waits out
// workerd's own hibernation of an idle object that holds an open WebSocket.
import { Schema } from "effect";
import { deepStrictEqual, notStrictEqual, strictEqual } from "node:assert";
import { Doc } from "../src/core.ts";
import type { Op } from "../src/core.ts";
import { History } from "../src/history.ts";
import { ServerMessage } from "../src/protocol.ts";
import { guest, openSocket } from "./session.ts";

const base = process.argv.find((arg) => arg.startsWith("http")) ?? "http://localhost:1337";
const session = await guest(base);
const fetch = session.fetch;
const score = await session.create("hibernate");
const say = (line: string) => Bun.write(Bun.stdout, `${line}\n`);
const parse = Schema.decodeUnknownSync(Schema.fromJsonString(ServerMessage));

const connect = async () => {
  const socket = openSocket(
    `${base.replace("http", "ws")}/scores/${score}/ws?client=h`,
    session.headers,
  );
  const inbox: Array<ServerMessage> = [];
  socket.addEventListener("message", (event) => inbox.push(parse(String(event.data))));
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });
  return {
    socket,
    next: async () => {
      const deadline = Date.now() + 5000;
      while (inbox.length === 0) {
        if (Date.now() > deadline) {
          throw new Error("no message in 5s");
        }
        await Bun.sleep(20);
      }
      return inbox.shift();
    },
    submit: (id: string, baseSeq: number, op: Op) =>
      socket.send(JSON.stringify({ _tag: "Submit", id, base: baseSeq, op })),
  };
};
const insert = (line: string): Op => ({
  _tag: "ReplaceMeasures",
  from: 0,
  count: 0,
  lines: [line],
});
const Look = Schema.Struct({ seq: Schema.Int, doc: Doc });
const look = async () => {
  const response = await fetch(`${base}/scores/${score}`);
  return {
    ...Schema.decodeUnknownSync(Look)(await response.json()),
    instance: response.headers.get("x-room-instance"),
  };
};

const first = await connect();
await first.next();
first.submit("h1", 0, insert("q 3/3 |"));
strictEqual((await first.next())?._tag, "Applied");
const before = await look();
strictEqual(before.seq, 1);

// h2 goes out and the object is reset straight after: the Applied may or may not have been sent.
first.submit("h2", 1, insert("q 5/2 |"));
await fetch(`${base}/scores/${score}/evict`, { method: "POST" }).catch(() => undefined);
await Bun.sleep(500);

const after = await look();
notStrictEqual(after.instance, before.instance);
await say("ok  the object was rebuilt (a new instance answered)");
strictEqual(after.doc.measures.includes("q 3/3 |"), true);
await say(`ok  h1 survived: seq ${after.seq}, measures ${JSON.stringify(after.doc.measures)}`);

// A reconnecting client does what src/client.ts does: it resends every op it has no Applied for, same id, same base.
const second = await connect();
const snapshot = await second.next();
strictEqual(snapshot?._tag, "Snapshot");
second.submit("h2", 1, insert("q 5/2 |"));
const resent = await second.next();
strictEqual(resent?._tag, "Applied");
if (resent?._tag === "Applied") {
  strictEqual(resent.seq, 2);
  strictEqual(resent.id, "h2");
}
const final = await look();
deepStrictEqual(final.doc.measures, ["q 5/2 |", "q 3/3 |", "q r |"]);
strictEqual(final.seq, 2);
await say(
  "ok  the pending op h2 was applied exactly once, whether or not the first copy reached the log",
);

const history = Schema.decodeUnknownSync(History)(
  await (await fetch(`${base}/scores/${score}/history`)).json(),
);
deepStrictEqual(
  history.entries.map((entry) => entry.id),
  ["h2", "h1"],
);
await say("ok  the log holds h1 and h2 once each");

if (process.argv.includes("--idle")) {
  const idle = await connect();
  await idle.next();
  const asleep = await look();
  await say("waiting 30s with an idle socket open");
  await Bun.sleep(30_000);
  const woke = await look();
  idle.submit("h3", 2, insert("q 7/1 |"));
  strictEqual((await idle.next())?._tag, "Applied");
  await say(
    `ok  an idle socket still worked after 30s; the object was ${woke.instance === asleep.instance ? "NOT " : ""}rebuilt in the meantime`,
  );
}
first.socket.close();
second.socket.close();
await say("all hibernation checks passed");
