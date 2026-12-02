# tab-sync

A prototype of syncing guitar-tab scores through Cloudflare Durable Objects. One Durable Object (`ScoreRoom`) per score
orders every edit; clients apply edits optimistically and rebase the ones the server has not confirmed. No CRDT.

- `src/core.ts`: the doc, the ops, `apply`, `transform`.
- `src/protocol.ts`: the JSON messages on the WebSocket.
- `src/client.ts`: the client state machine (pure): pending edits, per-tab selective undo and redo.
- `src/replica.ts`: the local-first replica in the browser. The whole client state lives in IndexedDB (`tab-sync` v3, store `replicas`, one record per score, written in one transaction before anything is answered or sent), so the page shows it at once, offline too, and undo survives a reload. One tab per score leads (Web Lock `tab-sync:<score>`): it holds the WebSocket and writes; other tabs send it their edits over a BroadcastChannel. When it closes, the next tab takes the lock and reconnects.
- `src/room.ts`: the Durable Object (SQLite: `doc`, the `ops` log, `snapshots`, `meta`; hibernatable WebSockets; an alarm that backs up to R2).
- `src/limits.ts`: every size and rate limit, with its number, in one table.
- `src/history.ts`: the JSON for the history, time-travel and restore routes.
- `src/worker.ts`: the front door: Better Auth at `/auth/*`, the library routes, and `/scores/:id/...` to the score's object after an access check. CORS (with credentials) for `http://localhost:*`.
- `src/auth.ts`: Better Auth on D1 (email + password, anonymous), PBKDF2 passwords, personal access tokens.
- `src/library.ts`: the D1 library (scores, shares, grants, agent tokens). `src/access.ts`: who may do what (pure).
- `migrations/`: the D1 schema, applied by Alchemy.
- `alchemy.run.ts`: the Alchemy stack. Separate from `../alchemy.run.ts`, so the apps' deploy is untouched.

## Run it locally

```sh
cd apps/tab-sync && bun run dev     # http://localhost:1337
bun run smoke                       # in another shell: checks the endpoints against it
bun test/auth.ts                    # accounts, tokens, library, sharing
```

`alchemy dev` runs the Worker and its Durable Object in a local workerd. It needs no Cloudflare account or login, and
reloads when a source file changes. Local state lives under `.alchemy/`. It also needs `TAB_SYNC_AUTH_SECRET` (Better Auth's signing secret)
in `apps/tab-sync/.env`, which is gitignored: `echo TAB_SYNC_AUTH_SECRET=$(openssl rand -hex 32) > .env`. A new binding or secret needs a restart of
`bun run dev`; plain source edits reload.

## Endpoints

Every `/scores/:id/...` route needs a sign-in and access to the score (see Accounts and library below): 401 without one, 404 for a
score that is not yours or shared with you, 403 for a write by a viewer.

| Route                      | What                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `GET /scores/:id/ws?client=&since=` | WebSocket. Sends a `Snapshot`; then `Submit` in, `Applied` (to everyone) or `Rejected` (to the sender) out. A reconnect sends `since`, the last seq it saw: the ops after it come first, as `Applied`, then the `Snapshot` (more than `replayOps` behind: the `Snapshot` alone, and the client rebases its unsent edits over the difference). |
| `GET /scores/:id`          | `{ seq, doc }` as JSON, for agents and MCP.                                              |
| `POST /scores/:id/ops`     | Body is a `Submit`. Answers `Applied` (200, also broadcast to the sockets) or `Rejected` (422). |
| `GET /scores/:id/history?before=&limit=` | Log entries newest first: `seq, id, client, user, at` and a summary of the op (measures removed and inserted at an index, or the new tuning). `next` is the `before` for the next page. Default 50, at most 200. |
| `GET /scores/:id/at/:seq` | `{ seq, doc }`: the doc as it was after op `seq`. 404 past the head. |
| `POST /scores/:id/restore?client=` | Body `{ "seq": n }`. Appends the ops (`diffOps`) that turn the current doc into the one at `n`, broadcasts them, answers `{ seq, restoredFrom, applied }`. A restore is ordinary history, so it can be undone by restoring the seq before it. Nothing is rewritten. |
| `GET /scores/:id/export` | The doc as tab text (`text/plain`), with the score id, seq and tuning in `#` comment lines at the top. |
| `GET /scores/:id/backups[/:seq]` | The R2 backup keys of this score, or one backup's JSON. |
| `POST /scores/:id/evict` | Test only: resets the object (`state.abort`). The worker answers 404 unless its Host is localhost. |

A score that was never written starts as one measure `q r |` in standard tuning.

On a `Submit` the room looks the op id up in the log first (a resend gets the original `Applied`, to the sender only).
Otherwise it transforms the op against every logged op after `base`, applies it, logs it and broadcasts it. An op that
transforms away or fails `apply` is `Rejected`.

## Limits

All in `src/limits.ts`. An over-limit Submit is answered `Rejected` with the reason, not dropped.

| Limit | Value | Over it |
| --- | --- | --- |
| WebSocket message, POST body | 64 KB | WebSocket closes with 1009; POST gets 413 |
| Measures per score | 2000 | Rejected |
| Characters per measure line | 2048 | Rejected |
| Tuning strings | 12 | Rejected |
| Ops per connection | 20 per second, burst 40 (token bucket) | Rejected, "rate limit" |
| Sockets per score | 32 | the upgrade gets 429 |
| Missed ops replayed on a reconnect | 500 | the `Snapshot` alone |

The bucket is per WebSocket connection, and per `cf-connecting-ip` for POSTs. It lives in the object's memory, so a rebuilt
object gives everyone a full bucket again. A POST body is checked by `content-length` and again once read; a chunked body
is read whole before it is refused.

## History, snapshots, restore

Ops are never deleted. Every 200 ops the room stores the whole doc in `snapshots`, so `/at/:seq` replays from the nearest
snapshot (at most 199 ops) instead of from seq 0. `/restore` computes `diffOps(current, then)` and appends the result as
ordinary ops with ids `restore-<uuid>-<n>`, from the `client` query parameter (default `restore`).

## Backups

Two layers:

1. R2. The stack declares the `Backups` bucket (`src/room.ts`) and binds it to the Worker. After a change the room arms an
   alarm: at most one backup per score per 10 minutes, the first one right away. It writes `scores/<id>/<seq>.json`
   (`{ id, seq, at, doc }`) if the seq moved since the last one. A failed write throws, and Cloudflare retries the alarm.
   Backups are kept; nothing prunes them. `alchemy dev` runs a local R2.
2. Point-in-time recovery. Cloudflare keeps 30 days of history for SQLite-backed Durable Objects, and
   `state.storage.getCurrentBookmark()` / `onNextSessionRestoreBookmark()` restore a score to any moment in it. Production
   only: local `alchemy dev` has no PITR, and nothing here calls it. It is the answer to "the whole object is wrong", where
   `/restore` answers "undo these edits".

## Tests

`bun test` runs the pure logic (`core`, `client`, `limits`, `access`, passwords and tokens). Against a running `bun run dev`:

- `bun run smoke`: endpoints, history, restore, export, an R2 backup, every limit, and 205 ops across a snapshot.
- `bun test/auth.ts`: a guest signs up, makes a score, connects with the cookie, mints a token and POSTs ops with it, shares as viewer (reads, cannot write: WebSocket, POST, restore, PATCH, DELETE), shares as editor to someone with no account, revokes, upgrades the guest to an email account keeping the library, signs in as a guest with scores, deletes.
- `bun test/hibernation.ts [--idle]`: state surviving the object being rebuilt.

What the hibernation test can and cannot show. It evicts the object with `/evict` (`state.abort`, which discards the
isolate, as an eviction does) while an op is in flight, then reads the doc and seq from a new instance (told apart by the
`x-room-instance` header, which changes on each construction), reconnects, and resends the op with its old id: it is
applied once. `--idle` leaves a socket open for 30 s with no traffic, so workerd's own hibernation evicts the object, then
sends an op over that same socket. Not simulated: killing the whole `alchemy dev` process (the SQLite file lives under
`.alchemy/`, so it should survive), and production eviction, where Cloudflare may also move the object between machines.

## Accounts and library

**Better Auth** (`better-auth` 1.7) runs in the Worker on D1; it works in local workerd as is. Mounted at `/auth`. Methods: email + password and
anonymous (guest) accounts. Passwords use PBKDF2-SHA256 (100k iterations, the Workers cap) instead of Better Auth's default scrypt, which is too
heavy for a Worker's CPU budget. The session is the `better-auth.session_token` cookie: HttpOnly, `SameSite=Lax`, not `Secure` locally.
The page (`localhost:5192`) and the Worker (`localhost:1337`) are the same site, so the cookie rides on `fetch(url, { credentials: "include" })`
and on the WebSocket with no other setup. Agents send `Authorization: Bearer tab_...`.

**For the page** (all JSON; use `credentials: "include"`; errors are `{ error }`):

| Route | What |
| --- | --- |
| `POST /auth/sign-in/anonymous` | A guest account and its cookie. Do this on first load when `GET /me` is 401. |
| `POST /auth/sign-up/email` `{ email, password, name }` | New account, signed in. |
| `POST /auth/sign-in/email` `{ email, password }` | Sign in. If a guest session is sent along, the guest's scores, grants and tokens move into the account. |
| `POST /auth/sign-out` | Ends the session. |
| `POST /me/upgrade` `{ email, password, name? }` | Guest to email account in place: same user id, same library, same cookie. 409 if the email has an account (sign in to it instead). |
| `GET /me` | `{ id, name, email \| null, anonymous, via: "session" \| "token" }`. |
| `GET /scores` | `{ scores: [{ id, title, tags, created, updated, role, owner }] }`: mine first (`role: "owner"`), then shared with me (`"viewer"` or `"editor"`). |
| `POST /scores` `{ title? }` | 201 and the score; its room is created empty (`q r |`). Connect to `ws://localhost:1337/scores/:id/ws`. |
| `PATCH /scores/:id` `{ title?, tags? }` | Owner only. |
| `DELETE /scores/:id` | Owner only. Removes the row, its shares and grants, and wipes the room (storage, alarm, R2 backups); open sockets close. |
| `POST /scores/:id/shares` `{ role: "viewer" \| "editor" }` | Owner only. 201 `{ token, role, url }`: an unlisted link. `GET` lists them; `DELETE /scores/:id/shares/:token` revokes the link and the access it granted. |
| `GET /share/:token` | Opens a link: the score joins the visitor's library with the link's role (a second link only raises viewer to editor) and the response is the score. With no session the Worker makes the visitor a guest and sets the cookie. The page's `/s/:token` route should call this, then open the score. |
| `GET /me/tokens`, `POST /me/tokens` `{ name? }`, `DELETE /me/tokens/:id` | Personal access tokens for agents. `POST` answers 201 `{ id, name, created, token }`: the token is shown once, only its SHA-256 is stored. Needs a session (a token cannot mint tokens). Set it as `TAB_TOKEN` for the MCP server. |

The other `/scores/:id/*` routes above (WebSocket, `GET`, `/ops`, `/history`, `/restore`, ...) are the same, with access checked first. A viewer may read
and open the WebSocket, but a `Submit` from one is answered `Rejected` ("read only"), and `POST`s are 403. `/scores/:id` `updated` moves on PATCH and on
POSTs through the Worker, not on WebSocket edits.

How the room knows who is writing: the Worker authenticates, drops any `x-tab-*` headers the client sent, and sets `x-tab-user` and `x-tab-role`; the
room stores the user on each op (`ops.user`, shown by `/history`) and on each socket (it survives hibernation). A missing role is a viewer.
A request with cookies from an `Origin` that is not localhost is refused (writes and WebSocket upgrades); bearer requests carry no ambient authority and are not.

D1 holds Better Auth's `user, session, account, verification` and the library's `scores, shares, grants, agent_tokens` (`migrations/0001_init.sql`).
The stack names the database; `alchemy dev` runs a local one and applies the migrations. Add a new numbered file for any schema change; applied files cannot change.

## Not in the prototype

- Magic link, passkeys, Google sign-in, email verification and password reset (no mail is sent). Better Auth has plugins for all of them.
- MCP OAuth: agents use a pasted personal access token. Tokens never expire and have no scopes.
- Deployed settings: cookies would need `Secure` (and `SameSite=None` if the page is on another site), `trustedOrigins` and CORS for the real page origin, and `TAB_SYNC_AUTH_SECRET` as a real secret. Local-only today.
- Tags and titles are the owner's: an editor cannot rename, and a viewer cannot keep their own tags. No folders.
- Rate limiting sign-ups (Better Auth's limiter is off in dev), and cleaning up old guest accounts.
- Compacting the op log. It grows forever; snapshots only bound replay.
- Rate limiting across objects (one caller opening many scores).
