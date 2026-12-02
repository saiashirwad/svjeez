// Run against `bun run dev`: `bun test/auth.ts [http://localhost:1337]`. Accounts, tokens, the library, sharing, access control.
import { Schema } from "effect";
import { deepStrictEqual, ok, strictEqual } from "node:assert";
import type { Op } from "../src/core.ts";
import { History } from "../src/history.ts";
import { ServerMessage } from "../src/protocol.ts";
import { guest, openSocket, ORIGIN, read, signIn } from "./session.ts";

const base = process.argv[2] ?? "http://localhost:1337";
const say = (line: string) => Bun.write(Bun.stdout, `${line}\n`);
const parse = Schema.decodeUnknownSync(Schema.fromJsonString(ServerMessage));
const Me = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  email: Schema.NullOr(Schema.String),
  anonymous: Schema.Boolean,
  via: Schema.String,
});
const Scores = Schema.Struct({
  scores: Schema.Array(
    Schema.Struct({ id: Schema.String, title: Schema.String, role: Schema.String }),
  ),
});
const Tokens = Schema.Struct({
  tokens: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
});
const Minted = Schema.Struct({ id: Schema.String, token: Schema.String });
const Link = Schema.Struct({ token: Schema.String });
const Shares = Schema.Struct({ shares: Schema.Array(Link) });
const Titled = Schema.Struct({ title: Schema.String });
const Roled = Schema.Struct({ role: Schema.String });
const Seq = Schema.Struct({ seq: Schema.Int });
const json = { "content-type": "application/json" };
const insert = (from: number, line: string): Op => ({
  _tag: "ReplaceMeasures",
  from,
  count: 0,
  lines: [line],
});
const submit = (id: string, base: number, op: Op) =>
  JSON.stringify({ _tag: "Submit", id, base, op });

/** A socket as a session opens it; `next` waits for the following message. */
const connect = async (headers: Record<string, string>, score: string) => {
  const socket = openSocket(`${base.replace("http", "ws")}/scores/${score}/ws?client=t`, headers);
  const inbox: Array<ServerMessage> = [];
  socket.addEventListener("message", (event) => inbox.push(parse(String(event.data))));
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });
  return {
    socket,
    next: async () => {
      for (let waited = 0; inbox.length === 0; waited += 20) {
        if (waited > 5000) {
          throw new Error("no message in 5s");
        }
        await Bun.sleep(20);
      }
      return inbox.shift();
    },
  };
};

// 1. A guest signs up, makes a score and edits it over a WebSocket with the cookie.
const ann = await guest(base);
const me = await read(await ann.fetch(`${base}/me`), Me);
deepStrictEqual([me.name, me.email, me.anonymous, me.via], ["Anonymous", null, true, "session"]);
await say("ok  a guest account has a session cookie and /me says anonymous");

strictEqual((await fetch(`${base}/me`)).status, 401);
strictEqual((await fetch(`${base}/scores`)).status, 401);
await say("ok  no cookie, no token: 401");

const score = await ann.create("Autumn leaves");
const listed = await read(await ann.fetch(`${base}/scores`), Scores);
deepStrictEqual(
  listed.scores.map((s) => [s.id, s.title, s.role]),
  [[score, "Autumn leaves", "owner"]],
);
const patched = await ann.fetch(`${base}/scores/${score}`, {
  method: "PATCH",
  headers: json,
  body: JSON.stringify({ title: "Autumn Leaves", tags: ["jazz", "standard"] }),
});
strictEqual((await read(patched, Titled)).title, "Autumn Leaves");
await say("ok  POST /scores and GET /scores list it as owner; PATCH renames and tags it");

const socket = await connect(ann.headers, score);
strictEqual((await socket.next())?._tag, "Snapshot");
socket.socket.send(submit("a1", 0, insert(1, "q 3/3 |")));
strictEqual((await socket.next())?._tag, "Applied");
await say("ok  the owner's WebSocket (cookie) got the Snapshot and had an op Applied");

// 2. A personal access token acts as the user.
const minted = await ann.fetch(`${base}/me/tokens`, {
  method: "POST",
  headers: json,
  body: JSON.stringify({ name: "my agent" }),
});
strictEqual(minted.status, 201);
const { token, id: tokenId } = await read(minted, Minted);
ok(token.startsWith("tab_"));
const tokens = await read(await ann.fetch(`${base}/me/tokens`), Tokens);
deepStrictEqual(
  tokens.tokens.map((t) => [t.id, t.name, Object.keys(t).length]),
  [[tokenId, "my agent", 2]],
);
const bearer = { authorization: `Bearer ${token}` };
const viaToken = await fetch(`${base}/scores/${score}/ops?client=agent`, {
  method: "POST",
  headers: bearer,
  body: submit("t1", 1, insert(2, "q 5/3 |")),
});
strictEqual(viaToken.status, 200);
strictEqual((await read(await fetch(`${base}/me`, { headers: bearer }), Me)).id, ann.user);
strictEqual((await fetch(`${base}/me/tokens`, { method: "POST", headers: bearer })).status, 403);
strictEqual(
  (await fetch(`${base}/scores`, { headers: { authorization: "Bearer tab_00" } })).status,
  401,
);
await say(
  "ok  a bearer token POSTs ops and acts as its owner; it cannot mint tokens; a bad one is 401",
);

const entries = (await read(await ann.fetch(`${base}/scores/${score}/history`), History)).entries;
deepStrictEqual(
  entries.map((e) => [e.id, e.user]),
  [
    ["t1", ann.user],
    ["a1", ann.user],
  ],
);
await say("ok  history records the user on each op");

// 3. A viewer link: read, not write.
const link = await ann.fetch(`${base}/scores/${score}/shares`, {
  method: "POST",
  headers: json,
  body: JSON.stringify({ role: "viewer" }),
});
strictEqual(link.status, 201);
const { token: viewerLink } = await read(link, Link);
const bob = await guest(base);
strictEqual((await bob.fetch(`${base}/scores/${score}`)).status, 404);
const opened = await bob.fetch(`${base}/share/${viewerLink}`);
strictEqual(opened.status, 200);
strictEqual((await read(opened, Roled)).role, "viewer");
const bobs = await read(await bob.fetch(`${base}/scores`), Scores);
deepStrictEqual(
  bobs.scores.map((s) => [s.id, s.role]),
  [[score, "viewer"]],
);
strictEqual((await read(await bob.fetch(`${base}/scores/${score}`), Seq)).seq, 2);
await say("ok  a share link adds the score to a guest's library as a viewer, who can read it");

const viewerSocket = await connect(bob.headers, score);
strictEqual((await viewerSocket.next())?._tag, "Snapshot");
viewerSocket.socket.send(submit("v1", 2, insert(3, "q 7/3 |")));
const refused = await viewerSocket.next();
ok(refused?._tag === "Rejected" && refused.reason.includes("read only"));
const post = (who: typeof bob, extra: Record<string, string> = {}) =>
  who.fetch(`${base}/scores/${score}/ops`, {
    method: "POST",
    headers: extra,
    body: submit("v2", 2, insert(3, "q 7/3 |")),
  });
strictEqual((await post(bob)).status, 403);
// The room's trust headers are the worker's to set: a client's own are dropped.
strictEqual((await post(bob, { "x-tab-role": "owner", "x-tab-user": ann.user })).status, 403);
strictEqual(
  (await bob.fetch(`${base}/scores/${score}/restore`, { method: "POST", body: '{"seq":0}' }))
    .status,
  403,
);
strictEqual((await bob.fetch(`${base}/scores/${score}`, { method: "DELETE" })).status, 403);
strictEqual(
  (
    await bob.fetch(`${base}/scores/${score}`, {
      method: "PATCH",
      headers: json,
      body: '{"title":"mine"}',
    })
  ).status,
  403,
);
strictEqual(
  (
    await bob.fetch(`${base}/scores/${score}/shares`, {
      method: "POST",
      headers: json,
      body: '{"role":"editor"}',
    })
  ).status,
  403,
);
strictEqual((await read(await bob.fetch(`${base}/scores/${score}`), Seq)).seq, 2);
await say(
  "ok  the viewer's WebSocket Submit is Rejected, and POST ops/restore/PATCH/DELETE/shares are 403 (spoofed headers too)",
);

// 4. An editor link, opened by someone with no account at all: the worker makes them a guest.
const editorLink = await read(
  await ann.fetch(`${base}/scores/${score}/shares`, {
    method: "POST",
    headers: json,
    body: '{"role":"editor"}',
  }),
  Link,
);
const anyone = await fetch(`${base}/share/${editorLink.token}`, { headers: { origin: ORIGIN } });
strictEqual(anyone.status, 200);
const cookie = anyone.headers
  .getSetCookie()
  .map((c) => c.slice(0, c.indexOf(";")))
  .join("; ");
ok(cookie.includes("better-auth.session_token"));
const carol = { cookie, origin: ORIGIN };
const edited = await fetch(`${base}/scores/${score}/ops?client=carol`, {
  method: "POST",
  headers: carol,
  body: submit("c1", 2, insert(3, "q 7/3 |")),
});
strictEqual(edited.status, 200);
strictEqual((await read(await fetch(`${base}/me`, { headers: carol }), Me)).anonymous, true);
await say("ok  an editor link opened with no account makes a guest with a cookie, who can edit");

// 5. Revoking a link takes its grants back.
const shares = await read(await ann.fetch(`${base}/scores/${score}/shares`), Shares);
strictEqual(shares.shares.length, 2);
const revoked = await ann.fetch(`${base}/scores/${score}/shares/${viewerLink}`, {
  method: "DELETE",
});
strictEqual(revoked.status, 200);
strictEqual((await bob.fetch(`${base}/scores/${score}`)).status, 404);
strictEqual((await fetch(`${base}/share/${viewerLink}`, { headers: bob.headers })).status, 404);
await say("ok  deleting a share revokes the access it gave");

// 6. Upgrade in place: the guest keeps their id, scores and tokens.
const email = `ann-${crypto.randomUUID().slice(0, 8)}@example.com`;
const password = "correct horse battery";
const upgraded = await ann.fetch(`${base}/me/upgrade`, {
  method: "POST",
  headers: json,
  body: JSON.stringify({ email, password, name: "Ann" }),
});
strictEqual(upgraded.status, 200);
const after = await read(await ann.fetch(`${base}/me`), Me);
deepStrictEqual([after.id, after.email, after.anonymous], [ann.user, email, false]);
strictEqual(
  (await ann.fetch(`${base}/me/upgrade`, { method: "POST", headers: json, body: "{}" })).status,
  400,
);
const again = await signIn(base, email, password);
strictEqual(again.user, ann.user);
const kept = await read(await again.fetch(`${base}/scores`), Scores);
deepStrictEqual(
  kept.scores.map((s) => s.id),
  [score],
);
strictEqual((await fetch(`${base}/scores`, { headers: bearer })).status, 200);
const wrong = await fetch(`${base}/auth/sign-in/email`, {
  method: "POST",
  headers: { origin: ORIGIN, ...json },
  body: JSON.stringify({ email, password: "wrong password!!" }),
});
strictEqual(wrong.status, 401);
await say(
  "ok  /me/upgrade kept the user id: email sign-in finds the same library, and the token still works",
);

// 7. The other way round: a guest who signs in to an existing account brings their scores along.
const visitor = await guest(base);
const sketch = await visitor.create("a guest's sketch");
const joined = await fetch(`${base}/auth/sign-in/email`, {
  method: "POST",
  headers: { ...visitor.headers, ...json },
  body: JSON.stringify({ email, password }),
});
strictEqual(joined.status, 200);
const merged = await read(await again.fetch(`${base}/scores`), Scores);
deepStrictEqual(merged.scores.map((s) => s.id).toSorted(), [score, sketch].toSorted());
await say("ok  a guest signing in to an account moves their scores into it (onLinkAccount)");

// 8. Deleting: the library row and the room go.
strictEqual((await again.fetch(`${base}/scores/${score}`, { method: "DELETE" })).status, 200);
strictEqual((await again.fetch(`${base}/scores/${score}`)).status, 404);
strictEqual((await fetch(`${base}/share/${editorLink.token}`, { headers: carol })).status, 404);
await say("ok  DELETE removed the score, its shares and its room");

await say("all auth checks passed");
process.exit(0);
