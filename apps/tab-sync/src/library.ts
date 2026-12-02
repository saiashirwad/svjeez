/** The score library in D1: who owns which score, who it is shared with, and the agents' tokens. */
import { D1 } from "@alchemy.run/cloudflare";
import { Effect, Schema } from "effect";
import { accessOf } from "./access.ts";
import type { Access, ShareRole } from "./access.ts";

/** Better Auth's tables and the library's, from `migrations/`. Alchemy applies the new files on each deploy and in `alchemy dev`. */
export const Library = D1.Database("Library", { migrations: "./migrations" });

export interface ScoreRow {
  readonly id: string;
  readonly owner: string;
  readonly title: string;
  readonly tags: string;
  readonly created: number;
  readonly updated: number;
}

/** A score as the API shows it. `role` is the caller's access. */
export interface ScoreView {
  readonly id: string;
  readonly title: string;
  readonly tags: ReadonlyArray<string>;
  readonly created: number;
  readonly updated: number;
  readonly role: Access;
  readonly owner: string;
}

const decodeTags = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Array(Schema.String)));

export const viewOf = (row: ScoreRow, role: Access): ScoreView => ({
  id: row.id,
  title: row.title,
  tags: decodeTags(row.tags),
  created: row.created,
  updated: row.updated,
  role,
  owner: row.owner,
});

/** Better Auth wants the D1 binding itself, not the Effect client around it. */
export type RawD1 = Effect.Success<D1.QueryDatabaseClient["raw"]>;

/** An anonymous account became (or signed in as) another: everything it had moves over. Plain promises: Better Auth calls it. */
export const transfer = (d1: RawD1, from: string, to: string) =>
  d1.batch([
    d1.prepare("UPDATE scores SET owner = ? WHERE owner = ?").bind(to, from),
    d1.prepare("UPDATE OR IGNORE grants SET user = ? WHERE user = ?").bind(to, from),
    d1.prepare("DELETE FROM grants WHERE user = ?").bind(from),
    d1.prepare("UPDATE agent_tokens SET user = ? WHERE user = ?").bind(to, from),
  ]);

export const makeLibrary = Effect.fn("Library.make")(function* () {
  const db = yield* D1.QueryDatabase(yield* Library);

  /** A score and the caller's access to it, or undefined: it does not exist, or is not theirs and was not shared with them. */
  const find = Effect.fn("Library.find")(function* (id: string, user: string) {
    const row = yield* db
      .prepare(
        `SELECT s.*, g.role AS grant FROM scores s
         LEFT JOIN grants g ON g.score = s.id AND g.user = ? WHERE s.id = ?`,
      )
      .bind(user, id)
      .first<ScoreRow & { grant: ShareRole | null }>();
    const access = row && accessOf(row, user, row.grant);
    return row && access ? { score: row, access } : undefined;
  });

  /** Mine, then shared with me; most recently changed first within each. */
  const list = Effect.fn("Library.list")(function* (user: string) {
    const mine = yield* db
      .prepare("SELECT * FROM scores WHERE owner = ? ORDER BY updated DESC")
      .bind(user)
      .all<ScoreRow>();
    const shared = yield* db
      .prepare(
        `SELECT s.*, g.role AS grant FROM grants g JOIN scores s ON s.id = g.score
         WHERE g.user = ? AND s.owner != ? ORDER BY s.updated DESC`,
      )
      .bind(user, user)
      .all<ScoreRow & { grant: ShareRole }>();
    return [
      ...mine.results.map((row) => viewOf(row, "owner")),
      ...shared.results.map((row) => viewOf(row, row.grant)),
    ];
  });

  const create = Effect.fn("Library.create")(function* (owner: string, title: string) {
    const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
    const now = Date.now();
    yield* db
      .prepare(
        "INSERT INTO scores (id, owner, title, tags, created, updated) VALUES (?, ?, ?, '[]', ?, ?)",
      )
      .bind(id, owner, title, now, now)
      .run();
    return viewOf({ id, owner, title, tags: "[]", created: now, updated: now }, "owner");
  });

  /** A score under an id the client chose: made if the id is free; the existing one if it is the owner's; undefined if it is another's. */
  const claim = Effect.fn("Library.claim")(function* (
    owner: string,
    id: string,
    title: string,
    tags: ReadonlyArray<string>,
  ) {
    const now = Date.now();
    const inserted = yield* db
      .prepare(
        `INSERT INTO scores (id, owner, title, tags, created, updated) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`,
      )
      .bind(id, owner, title, JSON.stringify(tags), now, now)
      .run();
    const row = yield* db.prepare("SELECT * FROM scores WHERE id = ?").bind(id).first<ScoreRow>();
    return row?.owner === owner
      ? { score: viewOf(row, "owner"), created: inserted.meta.changes > 0 }
      : undefined;
  });

  const touch = (id: string) =>
    db.prepare("UPDATE scores SET updated = ? WHERE id = ?").bind(Date.now(), id).run();

  const update = Effect.fn("Library.update")(function* (
    id: string,
    patch: {
      readonly title?: string | undefined;
      readonly tags?: ReadonlyArray<string> | undefined;
    },
  ) {
    yield* db
      .prepare(
        "UPDATE scores SET title = COALESCE(?, title), tags = COALESCE(?, tags), updated = ? WHERE id = ?",
      )
      .bind(patch.title ?? null, patch.tags ? JSON.stringify(patch.tags) : null, Date.now(), id)
      .run();
  });

  /** The score and everything that points at it. The room's own storage is wiped separately. */
  const remove = (id: string) =>
    db.batch([
      db.prepare("DELETE FROM scores WHERE id = ?").bind(id),
      db.prepare("DELETE FROM shares WHERE score = ?").bind(id),
      db.prepare("DELETE FROM grants WHERE score = ?").bind(id),
    ]);

  const share = Effect.fn("Library.share")(function* (score: string, role: ShareRole) {
    const token = crypto.randomUUID().replaceAll("-", "");
    yield* db
      .prepare("INSERT INTO shares (token, score, role, created) VALUES (?, ?, ?, ?)")
      .bind(token, score, role, Date.now())
      .run();
    return token;
  });

  const shares = (score: string) =>
    db
      .prepare("SELECT token, role, created FROM shares WHERE score = ? ORDER BY created")
      .bind(score)
      .all<{ token: string; role: ShareRole; created: number }>()
      .pipe(Effect.map((rows) => rows.results));

  /** Revoking the link also takes back what it granted. */
  const unshare = (score: string, token: string) =>
    db
      .batch([
        db.prepare("DELETE FROM grants WHERE via = ? AND score = ?").bind(token, score),
        db.prepare("DELETE FROM shares WHERE token = ? AND score = ?").bind(token, score),
      ])
      .pipe(Effect.map(([, deleted]) => (deleted?.meta.changes ?? 0) > 0));

  /** Opening a share link: the score joins the visitor's library with the link's role, unless they already have more. */
  const accept = Effect.fn("Library.accept")(function* (token: string, user: string) {
    const link = yield* db
      .prepare(
        "SELECT s.*, h.role AS role FROM shares h JOIN scores s ON s.id = h.score WHERE h.token = ?",
      )
      .bind(token)
      .first<ScoreRow & { role: ShareRole }>();
    if (!link) {
      return undefined;
    }
    if (link.owner !== user) {
      // A second link only ever raises a viewer to editor; the stronger role stays.
      yield* db
        .prepare(
          `INSERT INTO grants (user, score, role, via, created) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (user, score) DO UPDATE SET role = excluded.role, via = excluded.via
           WHERE grants.role = 'viewer' AND excluded.role = 'editor'`,
        )
        .bind(user, link.id, link.role, token, Date.now())
        .run();
    }
    const access = yield* find(link.id, user);
    return access && viewOf(access.score, access.access);
  });

  const mintToken = Effect.fn("Library.mintToken")(function* (
    user: string,
    name: string,
    hash: string,
  ) {
    const id = crypto.randomUUID().slice(0, 8);
    const created = Date.now();
    yield* db
      .prepare("INSERT INTO agent_tokens (id, user, name, hash, created) VALUES (?, ?, ?, ?, ?)")
      .bind(id, user, name, hash, created)
      .run();
    return { id, name, created };
  });

  const tokens = (user: string) =>
    db
      .prepare(
        "SELECT id, name, created, last_used AS lastUsed FROM agent_tokens WHERE user = ? ORDER BY created",
      )
      .bind(user)
      .all<{ id: string; name: string; created: number; lastUsed: number | null }>()
      .pipe(Effect.map((rows) => rows.results));

  const revokeToken = (user: string, id: string) =>
    db
      .prepare("DELETE FROM agent_tokens WHERE id = ? AND user = ?")
      .bind(id, user)
      .run()
      .pipe(Effect.map((result) => result.meta.changes > 0));

  /** The user a token belongs to; marks it used. */
  const userOfToken = Effect.fn("Library.userOfToken")(function* (hash: string) {
    const row = yield* db
      .prepare("SELECT id, user FROM agent_tokens WHERE hash = ?")
      .bind(hash)
      .first<{ id: string; user: string }>();
    if (row) {
      yield* db
        .prepare("UPDATE agent_tokens SET last_used = ? WHERE id = ?")
        .bind(Date.now(), row.id)
        .run();
    }
    return row?.user;
  });

  const userById = (id: string) =>
    db
      .prepare('SELECT id, name, email, isAnonymous FROM "user" WHERE id = ?')
      .bind(id)
      .first<{ id: string; name: string; email: string; isAnonymous: number | null }>();

  return {
    raw: db.raw,
    find,
    list,
    create,
    claim,
    touch,
    update,
    remove,
    share,
    shares,
    unshare,
    accept,
    mintToken,
    tokens,
    revokeToken,
    userOfToken,
    userById,
  };
});
