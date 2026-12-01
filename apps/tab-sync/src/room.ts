import { DurableObject, DurableObjectState, upgrade } from "@alchemy.run/cloudflare";
import type { WebSocket } from "@alchemy.run/cloudflare";
import { Effect, Schema } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { apply, Op, transform } from "./core.ts";
import type { Doc } from "./core.ts";
import { ClientMessage, ServerMessage } from "./protocol.ts";

/** One Durable Object per score. It holds the doc and the op log in SQLite and orders every edit. */
/** A new score: one measure with a quarter rest, in standard tuning. */
const EMPTY: Doc = { measures: ["q r |"], tuning: ["E", "B", "G", "D", "A", "E"] };

const encodeServer = Schema.encodeEffect(Schema.fromJsonString(ServerMessage));
const decodeClient = Schema.decodeUnknownEffect(Schema.fromJsonString(ClientMessage));
const decodeOp = Schema.decodeUnknownEffect(Schema.fromJsonString(Op));
const encodeOp = Schema.encodeEffect(Schema.fromJsonString(Op));
const decodeLines = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Array(Schema.String)));
const Attachment = Schema.Struct({ client: Schema.String });

const json = (body: unknown, status = 200) => HttpServerResponse.jsonUnsafe(body, { status });

export default class ScoreRoom extends DurableObject<ScoreRoom>()(
  "ScoreRoom",
  Effect.gen(function* () {
    const state = yield* DurableObjectState;

    return Effect.gen(function* () {
      const sql = state.storage.sql;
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
          at INTEGER NOT NULL
        )`,
      );
      yield* sql.exec(
        "INSERT OR IGNORE INTO doc (id, seq, measures, tuning) VALUES (1, 0, ?, ?)",
        JSON.stringify(EMPTY.measures),
        JSON.stringify(EMPTY.tuning),
      );

      const snapshot = Effect.gen(function* () {
        const row = yield* (yield* sql.exec<{ seq: number; measures: string; tuning: string }>(
          "SELECT seq, measures, tuning FROM doc WHERE id = 1",
        )).one();
        const doc = {
          measures: yield* decodeLines(row.measures),
          tuning: yield* decodeLines(row.tuning),
        };
        return { _tag: "Snapshot", seq: row.seq, doc } as const;
      }).pipe(Effect.orDie);

      /** Logs the op the sender submitted, or answers a resend of one the log already holds. */
      const submit = Effect.fn("ScoreRoom.submit")(function* (
        client: string,
        message: Extract<typeof ClientMessage.Type, { _tag: "Submit" }>,
      ) {
        const rejected = (reason: string) =>
          ({ _tag: "Rejected", id: message.id, reason }) as const;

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

        const current = yield* snapshot;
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

        const next = apply(current.doc, op);
        if (!next.ok) {
          return { reply: rejected(next.reason), fresh: false };
        }

        const seq = current.seq + 1;
        yield* sql.exec(
          "UPDATE doc SET seq = ?, measures = ?, tuning = ? WHERE id = 1",
          seq,
          JSON.stringify(next.doc.measures),
          JSON.stringify(next.doc.tuning),
        );
        yield* sql.exec(
          "INSERT INTO ops (seq, id, client, op, at) VALUES (?, ?, ?, ?, ?)",
          seq,
          message.id,
          client,
          yield* encodeOp(op),
          Date.now(),
        );
        return {
          reply: { _tag: "Applied", seq, id: message.id, client, op } as const,
          fresh: true,
        };
      });

      /** The Applied or Rejected answering a submit, whatever happens to the message. */
      const answer = (client: string, raw: unknown) =>
        decodeClient(raw).pipe(
          Effect.flatMap((message) => submit(client, message)),
          Effect.catchTag("SchemaError", (error) =>
            Effect.succeed({
              reply: { _tag: "Rejected", id: "", reason: error.message } as const,
              fresh: false,
            }),
          ),
          Effect.orDie,
        );

      return {
        fetch: Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const url = new URL(request.url, "http://score");

          if (request.headers["upgrade"] === "websocket") {
            const [response, socket] = yield* upgrade();
            const client = url.searchParams.get("client") ?? crypto.randomUUID();
            yield* socket.setAttachment(Attachment, { client }).pipe(Effect.orDie);
            yield* socket.send(yield* encodeServer(yield* snapshot).pipe(Effect.orDie));
            return response;
          }
          if (request.method === "POST" && url.pathname.endsWith("/ops")) {
            const body = yield* request.json.pipe(Effect.orElseSucceed(() => null));
            const client = url.searchParams.get("client") ?? "http";
            const { reply, fresh } = yield* answer(client, JSON.stringify(body));
            const text = yield* encodeServer(reply).pipe(Effect.orDie);
            if (fresh) {
              for (const peer of yield* state.getWebSockets()) {
                yield* peer.send(text);
              }
            }
            return HttpServerResponse.text(text, {
              status: reply._tag === "Applied" ? 200 : 422,
              contentType: "application/json",
            });
          }
          if (request.method === "GET") {
            const { seq, doc } = yield* snapshot;
            return json({ seq, doc });
          }
          return json({ error: "not found" }, 404);
        }).pipe(Effect.orDie),

        webSocketMessage: Effect.fn(function* (socket: WebSocket, message: string | ArrayBuffer) {
          const { client } = yield* socket.getAttachment(Attachment).pipe(Effect.orDie);
          const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
          const { reply, fresh } = yield* answer(client, raw);
          const text = yield* encodeServer(reply).pipe(Effect.orDie);
          if (fresh) {
            for (const peer of yield* state.getWebSockets()) {
              yield* peer.send(text);
            }
          } else {
            yield* socket.send(text);
          }
        }),

        webSocketClose: Effect.fn(function* (socket: WebSocket, code: number, reason: string) {
          yield* socket.close(code, reason);
        }),
      };
    });
  }),
) {}
