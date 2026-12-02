/**
 * The tab player's one database (bun:sqlite): pieces, their logs, and what is kept next to them (takes, drills and the
 * conversation). Nothing here knows about ops; the rooms (./rooms.ts) decide what to write.
 */
import { Database } from "bun:sqlite";
import { Context, Effect, Layer, Schema } from "effect";
import { LogEntry } from "../model/log.ts";
import { Drill, Message, Take } from "../model/passage.ts";
import { Piece } from "../model/piece.ts";

/** A piece as stored: the piece, the seq of its last log entry (0 for none) and when it last changed. */
export interface Stored {
  readonly piece: Piece;
  readonly seq: number;
  readonly updated: number;
}

/** Everything kept about one piece. */
export interface Everything extends Stored {
  readonly log: ReadonlyArray<LogEntry>;
  readonly takes: ReadonlyArray<Take>;
  readonly drills: ReadonlyArray<Drill>;
  readonly messages: ReadonlyArray<Message>;
}

/** A row of the library: enough to list a piece without reading it. */
export interface Listed {
  readonly id: string;
  readonly title: string;
  readonly measures: number;
  readonly seq: number;
  readonly updated: number;
}

/** What is kept next to a piece, by its table. */
export type Kept = "takes" | "drills" | "messages";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS pieces (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, measures INTEGER NOT NULL, seq INTEGER NOT NULL,
  updated REAL NOT NULL, body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS log (
  piece TEXT NOT NULL, seq INTEGER NOT NULL, op_id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (piece, seq)
);
CREATE TABLE IF NOT EXISTS takes (piece TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (piece, id));
CREATE TABLE IF NOT EXISTS drills (piece TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (piece, id));
CREATE TABLE IF NOT EXISTS messages (piece TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (piece, id));
`;

const Body = Schema.Struct({ body: Schema.String });
const Row = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  measures: Schema.Int,
  seq: Schema.Int,
  updated: Schema.Finite,
  body: Schema.String,
});
const decodeRows = Schema.decodeUnknownSync(Schema.Array(Row));
const decodeBodies = Schema.decodeUnknownSync(Schema.Array(Body));
const decodePiece = Schema.decodeSync(Schema.fromJsonString(Piece));
const decodeEntry = Schema.decodeSync(Schema.fromJsonString(LogEntry));
const decodeTake = Schema.decodeSync(Schema.fromJsonString(Take));
const decodeDrill = Schema.decodeSync(Schema.fromJsonString(Drill));
const decodeMessage = Schema.decodeSync(Schema.fromJsonString(Message));

/** The database, opened once per server. Every write is one transaction. */
export class Store extends Context.Service<
  Store,
  {
    readonly list: Effect.Effect<ReadonlyArray<Listed>>;
    /** Everything about a piece, or nothing for an id the library doesn't have. */
    readonly load: (id: string) => Effect.Effect<Everything | undefined>;
    /** Writes a piece as it is now, and appends the log entries that made it so. */
    readonly save: (stored: Stored, entries: ReadonlyArray<LogEntry>) => Effect.Effect<void>;
    readonly remove: (id: string) => Effect.Effect<void>;
    /** Adds or replaces one take, drill or message of a piece. */
    readonly put: (
      table: Kept,
      piece: string,
      value: Take | Drill | Message,
    ) => Effect.Effect<void>;
    readonly drop: (table: Kept, piece: string, id: string) => Effect.Effect<void>;
  }
>()("tab-player/Store") {
  /** The store in the SQLite file at `path` (":memory:" for one that lives as long as the server), closed with its scope. */
  static readonly layer = (path: string) =>
    Layer.effect(
      Store,
      Effect.gen(function* () {
        const db = yield* Effect.acquireRelease(
          Effect.sync(() => new Database(path, { create: true, strict: true })),
          (opened) => Effect.sync(() => opened.close()),
        );
        db.run("PRAGMA journal_mode = WAL");
        db.run(SCHEMA);

        const bodies = (table: string, piece: string) =>
          decodeBodies(
            db.query(`SELECT body FROM ${table} WHERE piece = ? ORDER BY rowid`).all(piece),
          ).map((row) => row.body);
        const save = db.transaction((stored: Stored, entries: ReadonlyArray<LogEntry>) => {
          db.query(
            `INSERT INTO pieces (id, title, measures, seq, updated, body) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET title = excluded.title, measures = excluded.measures,
             seq = excluded.seq, updated = excluded.updated, body = excluded.body`,
          ).run(
            stored.piece.id,
            stored.piece.title,
            stored.piece.measures.length,
            stored.seq,
            stored.updated,
            JSON.stringify(stored.piece),
          );
          const insert = db.query("INSERT INTO log (piece, seq, op_id, body) VALUES (?, ?, ?, ?)");

          for (const entry of entries) {
            insert.run(stored.piece.id, entry.seq, entry.opId, JSON.stringify(entry));
          }
        });
        const remove = db.transaction((id: string) => {
          for (const table of ["log", "takes", "drills", "messages"]) {
            db.query(`DELETE FROM ${table} WHERE piece = ?`).run(id);
          }
          db.query("DELETE FROM pieces WHERE id = ?").run(id);
        });

        return Store.of({
          list: Effect.sync(() =>
            decodeRows(db.query("SELECT * FROM pieces ORDER BY updated DESC").all()).map(
              ({ body: _, ...listed }) => listed,
            ),
          ),
          load: (id) =>
            Effect.sync(() => {
              const [row] = decodeRows(db.query("SELECT * FROM pieces WHERE id = ?").all(id));

              return row === undefined
                ? undefined
                : {
                    piece: decodePiece(row.body),
                    seq: row.seq,
                    updated: row.updated,
                    log: decodeBodies(
                      db.query("SELECT body FROM log WHERE piece = ? ORDER BY seq").all(id),
                    ).map((entry) => decodeEntry(entry.body)),
                    takes: bodies("takes", id).map((body) => decodeTake(body)),
                    drills: bodies("drills", id).map((body) => decodeDrill(body)),
                    messages: bodies("messages", id).map((body) => decodeMessage(body)),
                  };
            }),
          save: (stored, entries) => Effect.sync(() => save(stored, entries)),
          remove: (id) => Effect.sync(() => remove(id)),
          put: (table, piece, value) =>
            Effect.sync(() =>
              db
                .query(
                  `INSERT INTO ${table} (piece, id, body) VALUES (?, ?, ?)
                   ON CONFLICT (piece, id) DO UPDATE SET body = excluded.body`,
                )
                .run(piece, value.id, JSON.stringify(value)),
            ),
          drop: (table, piece, id) =>
            Effect.sync(() =>
              db.query(`DELETE FROM ${table} WHERE piece = ? AND id = ?`).run(piece, id),
            ),
        });
      }),
    );
}
