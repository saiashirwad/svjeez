import { Command } from "@effect/ui";
import { parse, tuningPitches } from "@svjeez/tab";
import { Context, Effect, Layer, Schema, Stream, SubscriptionRef } from "effect";
import { SyncStatus } from "tab-sync/client";
import type { Direction, Dropped, Undone } from "tab-sync/client";
import { connect, ReplicaLive } from "tab-sync/replica";
import { Doc, measuresOf, Op, textOf } from "tab-sync/core";
import { server } from "../product/api.ts";
import { record } from "../product/local.ts";
import { LibraryStore } from "../product/store.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { words } from "../doc/score.ts";

/** The score being synced: its id, how the connection looks, and the doc both sides last agreed on. */
export const SyncState = Schema.Struct({
  id: Schema.String,
  status: SyncStatus,
  /** Whether this tab holds the score's connection, or another tab of the browser does and this one goes through it. */
  leader: Schema.Boolean,
  /** The doc as last sent to or taken from the replica; null until the replica has one (from this browser, or the server). */
  shared: Schema.NullOr(Doc),
  /** How many edits and undos this page has sent. A view that has fewer (`made`) is from before the last one, and is passed over. */
  sent: Schema.Int,
});
export type SyncState = typeof SyncState.Type;

/**
 * The page's score and tuning as a sync doc: the score text cut into measures by `measuresOf`, comments and all, so
 * `textOf` gives the text back but for the whitespace `measuresOf` names. Undefined while either does not read, or
 * while the last measure has no beats yet.
 */
export const docOf = (model: Pick<TabPlayerModel, "doc" | "tuning">): Doc | undefined => {
  try {
    const tuning = words(model.tuning);

    tuningPitches(tuning);
    const measures = measuresOf(model.doc.score);

    // A measure still being typed, with no beats yet, waits.
    return parse(model.doc.score).measures.length === measures.length
      ? { measures, tuning }
      : undefined;
  } catch {
    return undefined;
  }
};

/** The sync state a page starts with: none without `?score=`. The replica this browser kept comes on `Sync.view`. */
export const startSync = (): SyncState | null => {
  const id =
    typeof location === "undefined" ? null : new URLSearchParams(location.search).get("score");

  return id === null || id === ""
    ? null
    : { id, status: "connecting", leader: false, shared: null, sent: 0 };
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

/**
 * The page's connection to a score's room. Without `?score=` its streams are empty and `submit` does nothing. With no
 * server (`VITE_TAB_SYNC_URL` unset) the score is its replica in this browser: edits are final once saved, each
 * is logged for the history, and `status` is `syncing` while a save is under way.
 */
export class Sync extends Context.Service<
  Sync,
  {
    /**
     * The doc to show, on each change: from the replica this browser keeps, at once, then as edits and the server
     * change it. `made` counts this page's `submit`s and `undo`s in it.
     */
    readonly view: Stream.Stream<{ readonly doc: Doc; readonly made: number }>;
    /** Edits that did not make it. */
    readonly dropped: Stream.Stream<Dropped>;
    readonly status: Stream.Stream<{ readonly status: SyncStatus; readonly leader: boolean }>;
    /** Sends the ops of an edit made on `base`; those of one `group` (a typing burst) undo as one step. */
    readonly submit: (
      base: Doc,
      ops: ReadonlyArray<Op>,
      group: number | null,
    ) => Effect.Effect<void>;
    /** Takes this page's own last edit back, or makes it again, leaving others' edits be. */
    readonly undo: (direction: Direction) => Effect.Effect<Omit<Undone, "state">>;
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
          undo: () => Effect.succeed({ done: false, skipped: 0 }),
        });
      }
      const url = server();
      const store = yield* LibraryStore;
      // The tab's id in the score's replica, which keys its undo history: kept for the tab's life, so a reload undoes
      // what the tab did before.
      const key = `tab-sync:tab:${state.id}`;
      const connection = yield* connect({
        url: url === undefined ? undefined : `${url}/scores/${encodeURIComponent(state.id)}/ws`,
        scoreId: state.id,
        tab: sessionStorage.getItem(key) ?? undefined,
        settled: (settled) => Effect.provideService(record(state.id, settled), LibraryStore, store),
      });
      // Requests of this page not yet saved.
      const saving = yield* SubscriptionRef.make(0);
      const saved = <A>(request: Effect.Effect<A>) =>
        Effect.ensuring(
          Effect.andThen(
            SubscriptionRef.update(saving, (n) => n + 1),
            request,
          ),
          SubscriptionRef.update(saving, (n) => n - 1),
        );

      sessionStorage.setItem(key, connection.tab);

      return Sync.of({
        view: connection.view,
        dropped: connection.dropped,
        status:
          url === undefined
            ? Stream.zipLatestAll(connection.status, SubscriptionRef.changes(saving)).pipe(
                Stream.map(([now, busy]) => ({
                  ...now,
                  status: busy > 0 ? ("syncing" as const) : now.status,
                })),
                Stream.changesWith((a, b) => a.status === b.status && a.leader === b.leader),
              )
            : connection.status,
        submit: (base, ops, group) => saved(connection.submit(base, ops, group ?? undefined)),
        undo: (direction) => saved(connection.undo(direction)),
      });
    }),
  );
}

/** Sends the ops of a local edit, made on `base`; `group` is the typing burst it is part of, if any. */
export class SubmitOps extends Command.Service<SubmitOps>()("sync/SubmitOps", {
  args: { base: Doc, ops: Schema.Array(Op), group: Schema.NullOr(Schema.Finite) },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const sync = yield* Sync;

      return ({ base, ops, group }) => sync.submit(base, ops, group);
    }),
  );
}

/** `Sync` over the browser's IndexedDB, Web Locks and WebSocket, and the Command that sends edits through it. */
export const SyncLive = Layer.provideMerge(
  SubmitOps.layer,
  Layer.provide(Sync.layer, Layer.mergeAll(ReplicaLive, LibraryStore.layer)),
);
