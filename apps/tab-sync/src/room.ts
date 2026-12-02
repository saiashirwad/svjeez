import { DurableObject, DurableObjectState, R2, upgrade } from "@alchemy.run/cloudflare";
import type { WebSocket } from "@alchemy.run/cloudflare";
import { Effect, Schema } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { apply, diffOps, Op, textOf, transform } from "./core.ts";
import type { Doc } from "./core.ts";
import { RestoreRequest, summarize } from "./history.ts";
import type { DocAt, History, Restored } from "./history.ts";
import { LIMITS, overLimit, take } from "./limits.ts";
import type { Bucket } from "./limits.ts";
import { ClientMessage, ServerMessage } from "./protocol.ts";

/** Where each score's JSON backups go: `scores/<id>/<seq>.json`. The binding is added to the Worker by the stack. */
export const Backups = R2.Bucket("Backups");

/** One Durable Object per score. It holds the doc and the op log in SQLite and orders every edit. */
/** A new score: one measure with a quarter rest, in standard tuning. */
const EMPTY: Doc = { measures: ["q r |"], tuning: ["E", "B", "G", "D", "A", "E"] };

const encodeServer = Schema.encodeEffect(Schema.fromJsonString(ServerMessage));
const decodeClient = Schema.decodeUnknownEffect(Schema.fromJsonString(ClientMessage));
const decodeRestore = Schema.decodeUnknownEffect(Schema.fromJsonString(RestoreRequest));
const decodeOp = Schema.decodeUnknownEffect(Schema.fromJsonString(Op));
const encodeOp = Schema.encodeEffect(Schema.fromJsonString(Op));
const decodeLines = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(Schema.String)));
/** `conn` names the connection for rate limiting; it survives hibernation, the bucket itself does not. */
const Attachment = Schema.Struct({
  client: Schema.String,
  conn: Schema.String,
  /** The Worker's word for who this is and what they may do, fixed when the socket was opened. */
  user: Schema.String,
  role: Schema.Literals(["owner", "editor", "viewer"]),
});

/** Who is writing. The Worker authenticates and sets `x-tab-user` and `x-tab-role`; the room trusts it. */
interface Who {
  readonly client: string;
  readonly user: string;
  readonly role: typeof Attachment.Type.role;
}

/** A missing or unknown role is a viewer: the room fails closed. */
const roleOf = (header: string | undefined): Who["role"] =>
  header === "owner" || header === "editor" ? header : "viewer";

const json = (body: unknown, status = 200) => HttpServerResponse.jsonUnsafe(body, { status });
const bytes = (text: string) => new TextEncoder().encode(text).byteLength;

export default class ScoreRoom extends DurableObject<ScoreRoom>()(
  "ScoreRoom",
  Effect.gen(function* () {
    const state = yield* DurableObjectState;
    const backups = yield* R2.ReadWriteBucket(Backups);

    return Effect.gen(function* () {
      const sql = state.storage.sql;
      /** Creates the tables. Runs when the object starts, and again after a delete wipes its storage. */
      const migrate = Effect.gen(function* () {
        yield* sql.exec(
          `CREATE TABLE IF NOT EXISTS doc (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          seq INTEGER NOT NULL,
          measures TEXT NOT NULL,
          tuning TEXT NOT NULL
        )`,
        );
        yield* sql.exec(
          `CREATE TABLE IF NOT EXISTS ops (
          seq INTEGER PRIMARY KEY,
          id TEXT NOT NULL UNIQUE,
          client TEXT NOT NULL,
          op TEXT NOT NULL,
          at INTEGER NOT NULL,
          user TEXT NOT NULL DEFAULT ''
        )`,
        );
        // Rooms made before accounts existed have no user column.
        const columns = yield* (yield* sql.exec<{ name: string }>(
          "PRAGMA table_info(ops)",
        )).toArray();
        if (!columns.some((column) => column.name === "user")) {
          yield* sql.exec("ALTER TABLE ops ADD COLUMN user TEXT NOT NULL DEFAULT ''");
        }
        // The doc after op `seq`, kept every LIMITS.snapshotEvery ops so replaying history is bounded. Nothing is compacted.
        yield* sql.exec(
          `CREATE TABLE IF NOT EXISTS snapshots (
          seq INTEGER PRIMARY KEY,
          measures TEXT NOT NULL,
          tuning TEXT NOT NULL
        )`,
        );
        // The score's id (the alarm has no request to read it from) and what the last R2 backup covered.
        yield* sql.exec(
          `CREATE TABLE IF NOT EXISTS meta (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          name TEXT NOT NULL,
          backup_seq INTEGER NOT NULL,
          backup_at INTEGER NOT NULL
        )`,
        );
        yield* sql.exec(
          "INSERT OR IGNORE INTO doc (id, seq, measures, tuning) VALUES (1, 0, ?, ?)",
          JSON.stringify(EMPTY.measures),
          JSON.stringify(EMPTY.tuning),
        );
        yield* sql.exec(
          "INSERT OR IGNORE INTO meta (id, name, backup_seq, backup_at) VALUES (1, '', 0, 0)",
        );
      });
      yield* migrate;

      let name = (yield* (yield* sql.exec<{ name: string }>(
        "SELECT name FROM meta WHERE id = 1",
      )).one()).name;
      /** Marks one construction of this object, so a test can tell the object was evicted and rebuilt. */
      const instance = crypto.randomUUID();
      /** Token buckets by connection. Memory only: an evicted object starts everyone with a full bucket. */
      const buckets = new Map<string, Bucket>();

      const head = Effect.gen(function* () {
        const row = yield* (yield* sql.exec<{ seq: number; measures: string; tuning: string }>(
          "SELECT seq, measures, tuning FROM doc WHERE id = 1",
        )).one();
        const doc = {
          measures: yield* decodeLines(row.measures),
          tuning: yield* decodeLines(row.tuning),
        };
        return { _tag: "Snapshot", seq: row.seq, doc } as const;
      }).pipe(Effect.orDie);

      /** The doc after op `seq`: the nearest snapshot at or before it, then the ops since. At most snapshotEvery are replayed. */
      const docAt = Effect.fn("ScoreRoom.docAt")(function* (seq: number) {
        const [snap] = yield* (yield* sql.exec<{ seq: number; measures: string; tuning: string }>(
          "SELECT seq, measures, tuning FROM snapshots WHERE seq <= ? ORDER BY seq DESC LIMIT 1",
          seq,
        )).toArray();
        let doc: Doc = snap
          ? { measures: yield* decodeLines(snap.measures), tuning: yield* decodeLines(snap.tuning) }
          : EMPTY;
        const rows = yield* (yield* sql.exec<{ op: string }>(
          "SELECT op FROM ops WHERE seq > ? AND seq <= ? ORDER BY seq",
          snap?.seq ?? 0,
          seq,
        )).toArray();
        for (const row of rows) {
          const next = apply(doc, yield* decodeOp(row.op));
          if (!next.ok) {
            return yield* Effect.die(`the log does not replay: ${next.reason}`);
          }
          doc = next.doc;
        }
        return doc;
      });

      /** Applies `op` to the doc as it is now, logs it as `id`, and asks for a backup. No transform: the caller has done that. */
      const append = Effect.fn("ScoreRoom.append")(function* (
        who: Pick<Who, "client" | "user">,
        id: string,
        op: Op,
      ) {
        const current = yield* head;
        const next = apply(current.doc, op);
        if (!next.ok) {
          return { ok: false, reason: next.reason } as const;
        }
        const tooBig = overLimit(next.doc);
        if (tooBig !== undefined) {
          return { ok: false, reason: tooBig } as const;
        }

        const seq = current.seq + 1;
        yield* sql.exec(
          "UPDATE doc SET seq = ?, measures = ?, tuning = ? WHERE id = 1",
          seq,
          JSON.stringify(next.doc.measures),
          JSON.stringify(next.doc.tuning),
        );
        yield* sql.exec(
          "INSERT INTO ops (seq, id, client, op, at, user) VALUES (?, ?, ?, ?, ?, ?)",
          seq,
          id,
          who.client,
          yield* encodeOp(op),
          Date.now(),
          who.user,
        );
        if (seq % LIMITS.snapshotEvery === 0) {
          yield* sql.exec(
            "INSERT OR IGNORE INTO snapshots (seq, measures, tuning) VALUES (?, ?, ?)",
            seq,
            JSON.stringify(next.doc.measures),
            JSON.stringify(next.doc.tuning),
          );
        }
        // A change wants a backup, at most one per interval: the alarm writes it.
        if ((yield* state.storage.getAlarm()) === null) {
          const { backup_at } = yield* (yield* sql.exec<{ backup_at: number }>(
            "SELECT backup_at FROM meta WHERE id = 1",
          )).one();
          yield* state.storage.setAlarm(Math.max(Date.now(), backup_at + LIMITS.backupIntervalMs));
        }
        return {
          ok: true,
          reply: { _tag: "Applied", seq, id, client: who.client, op } as const,
        } as const;
      });

      /** Logs the op the sender submitted, or answers a resend of one the log already holds. */
      const submit = Effect.fn("ScoreRoom.submit")(function* (
        who: Who,
        message: Extract<typeof ClientMessage.Type, { _tag: "Submit" }>,
      ) {
        const rejected = (reason: string) =>
          ({ _tag: "Rejected", id: message.id, reason }) as const;

        if (who.role === "viewer") {
          return {
            reply: rejected("read only: this score is shared with you as a viewer"),
            fresh: false,
          };
        }

        const known = yield* (yield* sql.exec<{ seq: number; client: string; op: string }>(
          "SELECT seq, client, op FROM ops WHERE id = ?",
          message.id,
        )).toArray();
        if (known[0]) {
          const op = yield* decodeOp(known[0].op);
          const applied = {
            _tag: "Applied",
            seq: known[0].seq,
            id: message.id,
            client: known[0].client,
            op,
          } as const;
          return { reply: applied, fresh: false };
        }

        const current = yield* head;
        if (message.base < 0 || message.base > current.seq) {
          return {
            reply: rejected(`base ${message.base} is outside 0..${current.seq}`),
            fresh: false,
          };
        }

        // Rewrite the op against every edit the sender had not seen, in order.
        const missed = yield* (yield* sql.exec<{ op: string }>(
          "SELECT op FROM ops WHERE seq > ? ORDER BY seq",
          message.base,
        )).toArray();
        let op: typeof Op.Type | undefined = message.op;
        for (const row of missed) {
          op = op && transform(op, yield* decodeOp(row.op));
        }
        if (op === undefined) {
          return {
            reply: rejected("an edit made since the sender's base removed what this one touched"),
            fresh: false,
          };
        }

        const appended = yield* append(who, message.id, op);
        return appended.ok
          ? { reply: appended.reply, fresh: true }
          : { reply: rejected(appended.reason), fresh: false };
      });

      /** The Applied or Rejected answering a submit, whatever happens to the message. `key` names who pays the rate limit. */
      const answer = (key: string, who: Who, raw: unknown) =>
        decodeClient(raw).pipe(
          Effect.flatMap((message) => {
            const spent = take(buckets.get(key), Date.now());
            if (buckets.size > 1000) {
              buckets.clear();
            }
            buckets.set(key, spent.bucket);
            return spent.allowed
              ? submit(who, message)
              : Effect.succeed({
                  reply: {
                    _tag: "Rejected",
                    id: message.id,
                    reason: `rate limit: at most ${LIMITS.opsPerSecond} ops a second (burst ${LIMITS.opsBurst}); retry shortly`,
                  } as const,
                  fresh: false,
                });
          }),
          Effect.catchTag("SchemaError", (error) =>
            Effect.succeed({
              reply: { _tag: "Rejected", id: "", reason: error.message } as const,
              fresh: false,
            }),
          ),
          Effect.orDie,
        );

      const broadcast = Effect.fn("ScoreRoom.broadcast")(function* (text: string) {
        for (const peer of yield* state.getWebSockets()) {
          yield* peer.send(text);
        }
      });

      /** The request body as text, or the 413 to send back when it is over the size limit. */
      const bounded = Effect.fn("ScoreRoom.bounded")(function* (
        request: HttpServerRequest.HttpServerRequest,
      ) {
        const declared = Number(request.headers["content-length"] ?? 0);
        const text = declared > LIMITS.maxMessageBytes ? "" : yield* request.text;
        if (declared > LIMITS.maxMessageBytes || bytes(text) > LIMITS.maxMessageBytes) {
          const rejected = {
            _tag: "Rejected",
            id: "",
            reason: `body is over ${LIMITS.maxMessageBytes} bytes`,
          };
          return { ok: false, response: json(rejected, 413) } as const;
        }
        return { ok: true, text } as const;
      });

      return {
        fetch: Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const url = new URL(request.url, "http://score");
          const route = /^\/scores\/([^/]+)(\/.*)?$/.exec(url.pathname);
          const path = route?.[2] ?? "";
          const sender = url.searchParams.get("client");
          const user = request.headers["x-tab-user"] ?? "";
          const role = roleOf(request.headers["x-tab-role"]);

          const id = decodeURIComponent(route?.[1] ?? "");
          if (id !== "" && id !== name) {
            name = id;
            yield* sql.exec("UPDATE meta SET name = ? WHERE id = 1", id);
          }

          if (request.headers["upgrade"] === "websocket") {
            if ((yield* state.getWebSockets()).length >= LIMITS.maxSocketsPerScore) {
              return json(
                { error: `a score takes at most ${LIMITS.maxSocketsPerScore} sockets` },
                429,
              );
            }
            const [response, socket] = yield* upgrade();
            const client = sender ?? crypto.randomUUID();
            yield* socket
              .setAttachment(Attachment, { client, conn: crypto.randomUUID(), user, role })
              .pipe(Effect.orDie);
            // A client back from a drop says the last seq it saw: the ops it missed come first, in order, so it rebases
            // its unsent edits over them. Too far back, or a seq this room never had, gets the Snapshot alone.
            const current = yield* head;
            const since = url.searchParams.get("since") ?? "";
            if (
              /^\d+$/.test(since) &&
              Number(since) <= current.seq &&
              current.seq - Number(since) <= LIMITS.replayOps
            ) {
              const missed = yield* (yield* sql.exec<{
                seq: number;
                id: string;
                client: string;
                op: string;
              }>(
                "SELECT seq, id, client, op FROM ops WHERE seq > ? ORDER BY seq",
                Number(since),
              )).toArray();
              for (const row of missed) {
                const applied = { _tag: "Applied", ...row, op: yield* decodeOp(row.op) } as const;
                yield* socket.send(yield* encodeServer(applied).pipe(Effect.orDie));
              }
            }
            yield* socket.send(yield* encodeServer(current).pipe(Effect.orDie));
            return response;
          }
          if (request.method === "POST" && path === "/ops") {
            const body = yield* bounded(request);
            if (!body.ok) {
              return body.response;
            }
            const key = `http:${request.headers["cf-connecting-ip"] ?? ""}`;
            const { reply, fresh } = yield* answer(
              key,
              { client: sender ?? "http", user, role },
              body.text,
            );
            const text = yield* encodeServer(reply).pipe(Effect.orDie);
            if (fresh) {
              yield* broadcast(text);
            }
            return HttpServerResponse.text(text, {
              status: reply._tag === "Applied" ? 200 : 422,
              contentType: "application/json",
            });
          }
          if (request.method === "POST" && path === "/restore") {
            if (role === "viewer") {
              return json({ error: "read only: this score is shared with you as a viewer" }, 403);
            }
            const body = yield* bounded(request);
            if (!body.ok) {
              return body.response;
            }
            const asked = yield* decodeRestore(body.text).pipe(Effect.option);
            const current = yield* head;
            if (asked._tag === "None" || asked.value.seq < 0 || asked.value.seq > current.seq) {
              return json({ error: `send {"seq": n} with n in 0..${current.seq}` }, 422);
            }
            // The ops that turn now into then, appended: the restore is itself history, and undoable.
            const ops = diffOps(current.doc, yield* docAt(asked.value.seq));
            const group = crypto.randomUUID();
            for (const [index, op] of ops.entries()) {
              const appended = yield* append(
                { client: sender ?? "restore", user },
                `restore-${group}-${index}`,
                op,
              );
              if (!appended.ok) {
                return json({ error: appended.reason }, 422);
              }
              yield* broadcast(yield* encodeServer(appended.reply).pipe(Effect.orDie));
            }
            const restored: typeof Restored.Type = {
              seq: (yield* head).seq,
              restoredFrom: asked.value.seq,
              applied: ops.length,
            };
            return json(restored);
          }
          if (path === "/init") {
            // The Worker touches a new score's object so it exists, with its id, before anyone connects.
            return json({ seq: (yield* head).seq });
          }
          if (path === "/wipe" && role === "owner") {
            // The score was deleted: close its sockets, drop its backups, then every table, and start empty.
            for (const peer of yield* state.getWebSockets()) {
              yield* peer.close(1000, "score deleted");
            }
            const listed = yield* backups.list({ prefix: `scores/${name}/` });
            if (listed.objects.length > 0) {
              yield* backups.delete(listed.objects.map((object) => object.key));
            }
            yield* state.storage.deleteAlarm();
            yield* state.storage.deleteAll();
            yield* migrate;
            name = "";
            return json({ wiped: true });
          }
          if (request.method === "POST" && path === "/evict") {
            // Resets this object's isolate, as an eviction would: the worker only lets localhost reach it.
            return yield* state.abort("evicted by request");
          }
          if (request.method === "GET" && path === "/history") {
            const current = yield* head;
            const before = Number(url.searchParams.get("before") ?? current.seq + 1);
            const asked = Number(url.searchParams.get("limit") ?? LIMITS.historyPage);
            if (!Number.isInteger(before) || !Number.isInteger(asked) || asked < 1) {
              return json({ error: "before and limit are positive integers" }, 400);
            }
            const limit = Math.min(asked, LIMITS.historyMaxPage);
            const rows = yield* (yield* sql.exec<{
              seq: number;
              id: string;
              client: string;
              user: string;
              op: string;
              at: number;
            }>(
              "SELECT seq, id, client, user, op, at FROM ops WHERE seq < ? ORDER BY seq DESC LIMIT ?",
              before,
              limit + 1,
            )).toArray();
            const page = rows.slice(0, limit);
            const history: typeof History.Type = {
              entries: yield* Effect.forEach(page, (row) =>
                decodeOp(row.op).pipe(
                  Effect.map((op) => ({
                    seq: row.seq,
                    id: row.id,
                    client: row.client,
                    user: row.user,
                    at: row.at,
                    op: summarize(op),
                  })),
                ),
              ),
              next: rows.length > limit ? (page.at(-1)?.seq ?? null) : null,
            };
            return json(history);
          }
          const at = request.method === "GET" ? /^\/at\/(\d+)$/.exec(path) : null;
          if (at) {
            const seq = Number(at[1]);
            if (seq > (yield* head).seq) {
              return json({ error: `the score has no seq ${seq}` }, 404);
            }
            const found: typeof DocAt.Type = { seq, doc: yield* docAt(seq) };
            return json(found);
          }
          if (request.method === "GET" && path === "/export") {
            const { seq, doc } = yield* head;
            const text = `# ${name} at seq ${seq}\n# tuning: ${doc.tuning.join(" ")}\n${textOf(doc)}\n`;
            return HttpServerResponse.text(text, { contentType: "text/plain; charset=utf-8" });
          }
          if (request.method === "GET" && path === "/backups") {
            const listed = yield* backups.list({ prefix: `scores/${name}/` });
            return json({
              backups: listed.objects.map((object) => ({
                key: object.key,
                size: object.size,
                uploaded: object.uploaded,
              })),
            });
          }
          const backup = request.method === "GET" ? /^\/backups\/(\d+)$/.exec(path) : null;
          if (backup) {
            const object = yield* backups.get(`scores/${name}/${backup[1]}.json`);
            return object
              ? HttpServerResponse.text(yield* object.text(), { contentType: "application/json" })
              : json({ error: "no such backup" }, 404);
          }
          if (request.method === "GET" && path === "") {
            const { seq, doc } = yield* head;
            const { n } = yield* (yield* sql.exec<{ n: number }>(
              "SELECT COUNT(*) AS n FROM snapshots",
            )).one();
            // Debug headers for the tests: which construction answered, and how many snapshots the object holds.
            return HttpServerResponse.jsonUnsafe(
              { seq, doc },
              { headers: { "x-room-instance": instance, "x-room-snapshots": String(n) } },
            );
          }
          return json({ error: "not found" }, 404);
        }).pipe(Effect.orDie),

        webSocketMessage: Effect.fn(function* (socket: WebSocket, message: string | ArrayBuffer) {
          if (
            (typeof message === "string" ? bytes(message) : message.byteLength) >
            LIMITS.maxMessageBytes
          ) {
            yield* socket.close(1009, "message too big");
            return;
          }
          const { client, conn, user, role } = yield* socket
            .getAttachment(Attachment)
            .pipe(Effect.orDie);
          const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
          const { reply, fresh } = yield* answer(conn, { client, user, role }, raw);
          const text = yield* encodeServer(reply).pipe(Effect.orDie);
          if (fresh) {
            yield* broadcast(text);
          } else {
            yield* socket.send(text);
          }
        }),

        webSocketClose: Effect.fn(function* (socket: WebSocket, code: number, reason: string) {
          const attached = yield* socket.getAttachment(Attachment).pipe(Effect.option);
          if (attached._tag === "Some") {
            buckets.delete(attached.value.conn);
          }
          yield* socket.close(code, reason);
        }),

        /** Writes the doc and its seq to R2, if it changed since the last backup. Armed by `append`, at most once per interval. */
        alarm: () =>
          Effect.gen(function* () {
            const { seq, doc } = yield* head;
            const meta = yield* (yield* sql.exec<{ backup_seq: number }>(
              "SELECT backup_seq FROM meta WHERE id = 1",
            )).one();
            if (seq === meta.backup_seq || name === "") {
              return;
            }
            const at = Date.now();
            yield* sql.exec("UPDATE meta SET backup_at = ? WHERE id = 1", at);
            yield* backups.put(
              `scores/${name}/${seq}.json`,
              JSON.stringify({ id: name, seq, at, doc }),
              {
                httpMetadata: { contentType: "application/json" },
              },
            );
            yield* sql.exec("UPDATE meta SET backup_seq = ? WHERE id = 1", seq);
          }).pipe(Effect.orDie),
      };
    });
  }).pipe(Effect.provide(R2.ReadWriteBucketBinding)),
) {}
