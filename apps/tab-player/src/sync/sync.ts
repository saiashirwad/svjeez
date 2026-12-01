import { Command } from "@effect/ui";
import { format, parse, tuningPitches } from "@svjeez/tab";
import { Context, Effect, Layer, Option, Schema, Stream } from "effect";
import { connect } from "tab-sync/client";
import type { Dropped } from "tab-sync/client";
import { Doc, Op, textOf } from "tab-sync/core";
import type { TabPlayerModel } from "../app/state.ts";
import { words } from "../doc/score.ts";

export const SyncStatus = Schema.Literals(["syncing", "synced", "offline"]);
export type SyncStatus = typeof SyncStatus.Type;

/** The score being synced: its id, how the connection looks, and the doc both sides last agreed on. */
export const SyncState = Schema.Struct({
  id: Schema.String,
  status: SyncStatus,
  /** The doc as last sent to or taken from the server; null until the first Snapshot (or a cached copy) arrives. */
  shared: Schema.NullOr(Doc),
});
export type SyncState = typeof SyncState.Type;

const cacheKey = (id: string) => `tab-player:doc:${id}`;

/** The page's score and tuning as a sync doc: one line per measure. Comments do not survive `format`. Undefined while either does not read. */
export const docOf = (model: Pick<TabPlayerModel, "doc" | "tuning">): Doc | undefined => {
  try {
    const tuning = words(model.tuning);

    tuningPitches(tuning);

    return { measures: format(parse(model.doc.score)).split("\n"), tuning };
  } catch {
    return undefined;
  }
};

/** The sync state a page starts with: none without `?score=`, else the copy the last visit left, if any. */
export const startSync = (): SyncState | null => {
  const id =
    typeof location === "undefined" ? null : new URLSearchParams(location.search).get("score");

  if (id === null || id === "") {
    return null;
  }
  const cached = localStorage.getItem(cacheKey(id));
  const shared =
    cached === null
      ? null
      : Option.getOrNull(Schema.decodeOption(Schema.fromJsonString(Doc))(cached));

  return { id, status: "syncing", shared };
};

/** Beats in the score, to keep a selection inside it. */
export const beatsOf = (score: string): number => {
  try {
    return parse(score).measures.reduce((sum, measure) => sum + measure.beats.length, 0);
  } catch {
    return 0;
  }
};

/** The model with a doc from the server in the page: no history step, no ops sent for it, the selection kept inside the score. */
export const adopt = (model: TabPlayerModel, doc: Doc): TabPlayerModel => {
  const last = beatsOf(textOf(doc)) - 1;
  const { selected } = model.doc;
  const next: TabPlayerModel = {
    ...model,
    tuning: doc.tuning.join(" "),
    doc: {
      ...model.doc,
      score: textOf(doc),
      selected:
        selected === null || last < 0
          ? null
          : { ...selected, from: Math.min(selected.from, last), to: Math.min(selected.to, last) },
    },
  };

  // Shared as the page reads it back, so a line the server holds in another spelling is not sent as a change.
  return { ...next, sync: model.sync && { ...model.sync, shared: docOf(next) ?? doc } };
};

/** This tab's id as a client of the room: kept for the tab's life, so a reload is the same client. */
const clientId = () => {
  const stored = sessionStorage.getItem("tab-sync:client");

  if (stored !== null) {
    return stored;
  }
  const made = crypto.randomUUID();

  sessionStorage.setItem("tab-sync:client", made);

  return made;
};

/** How many edits the client has kept for `id` because the server has not answered them (it persists them under this key). */
const unconfirmed = (id: string): number => {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(`tab-sync:${id}`) ?? "[]");

    return Array.isArray(stored) ? stored.length : 0;
  } catch {
    return 0;
  }
};

/** The page's connection to a score's room. Without `?score=` its streams are empty and `submit` does nothing. */
export class Sync extends Context.Service<
  Sync,
  {
    /** The doc to show, on each change, starting at the first Snapshot. */
    readonly view: Stream.Stream<Doc>;
    /** Edits that did not make it. */
    readonly dropped: Stream.Stream<Dropped>;
    readonly status: Stream.Stream<SyncStatus>;
    readonly submit: (ops: ReadonlyArray<Op>) => Effect.Effect<void>;
  }
>()("tab-player/Sync") {
  static readonly layer = Layer.effect(
    Sync,
    Effect.gen(function* () {
      const state = startSync();

      if (state === null) {
        return Sync.of({
          view: Stream.empty,
          dropped: Stream.empty,
          status: Stream.empty,
          submit: () => Effect.void,
        });
      }
      const base = import.meta.env.VITE_TAB_SYNC_URL ?? "ws://localhost:1337";
      const connection = yield* connect({
        url: `${base}/scores/${encodeURIComponent(state.id)}/ws`,
        scoreId: state.id,
        clientId: clientId(),
      });
      let heard = false;

      return Sync.of({
        view: connection.view.pipe(
          Stream.tap((doc) =>
            Effect.sync(() => {
              heard = true;
              localStorage.setItem(cacheKey(state.id), JSON.stringify(doc));
            }),
          ),
        ),
        dropped: connection.dropped,
        // The client has no status of its own: no Snapshot yet, or an edit unanswered for 3 s, reads as offline.
        status: Stream.tick("500 millis").pipe(
          Stream.scan(
            () => 0,
            (stuck) => (!heard || unconfirmed(state.id) > 0 ? stuck + 1 : 0),
          ),
          Stream.map((stuck): SyncStatus =>
            stuck === 0 ? "synced" : stuck < 6 ? "syncing" : "offline",
          ),
          Stream.changes,
        ),
        submit: (ops) => Effect.forEach(ops, connection.submit, { discard: true }),
      });
    }),
  );
}

/** Sends the ops of a local edit. */
export class SubmitOps extends Command.Service<SubmitOps>()("sync/SubmitOps", {
  args: { ops: Schema.Array(Op) },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const sync = yield* Sync;

      return ({ ops }) => sync.submit(ops);
    }),
  );
}

/** `Sync` and the Command that sends edits through it. */
export const SyncLive = Layer.provideMerge(SubmitOps.layer, Sync.layer);
