# tab-sync

A prototype of syncing guitar-tab scores through Cloudflare Durable Objects. One Durable Object (`ScoreRoom`) per score
orders every edit; clients apply edits optimistically and rebase the ones the server has not confirmed. No CRDT.

- `src/core.ts`: the doc, the ops, `apply`, `transform`.
- `src/protocol.ts`: the JSON messages on the WebSocket.
- `src/client.ts`: the client state machine and its reconnecting connection.
- `src/room.ts`: the Durable Object (SQLite: `doc` and the `ops` log; hibernatable WebSockets).
- `src/worker.ts`: routes `/scores/:id/...` to the score's object, with CORS for `http://localhost:*`.
- `alchemy.run.ts`: the Alchemy stack. Separate from `../alchemy.run.ts`, so the apps' deploy is untouched.

## Run it locally

```sh
cd apps/tab-sync && bun run dev     # http://localhost:1337
bun run smoke                       # in another shell: checks the endpoints against it
```

`alchemy dev` runs the Worker and its Durable Object in a local workerd. It needs no Cloudflare account or login, and
reloads when a source file changes. Local state lives under `.alchemy/`.

## Endpoints

| Route                      | What                                                                                      |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| `GET /scores/:id/ws?client=` | WebSocket. Sends a `Snapshot`; then `Submit` in, `Applied` (to everyone) or `Rejected` (to the sender) out. |
| `GET /scores/:id`          | `{ seq, doc }` as JSON, for agents and MCP.                                              |
| `POST /scores/:id/ops`     | Body is a `Submit`. Answers `Applied` (200, also broadcast to the sockets) or `Rejected` (422). |

A score that was never written starts as one measure `q r |` in standard tuning.

On a `Submit` the room looks the op id up in the log first (a resend gets the original `Applied`, to the sender only).
Otherwise it transforms the op against every logged op after `base`, applies it, logs it and broadcasts it. An op that
transforms away or fails `apply` is `Rejected`.

## Not in the prototype

- Auth: anyone who can reach the Worker can read and write any score. The client id is whatever the caller says.
- Rate limits and size limits (message size, measures per score, op log length, sockets per score).
- Compacting the op log. It grows forever; only ops after the oldest connected client's base are needed.
- Backups: Durable Object SQLite has point-in-time recovery, but nothing here uses or tests it.
- A score id allow-list or ownership: any id creates a score on first touch.
