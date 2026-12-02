/**
 * The local-first replica of a score, in the browser: the client state of `./client.ts`, persisted after each change,
 * shared by the tabs of one browser, and reconciled with the score's Durable Object over a WebSocket.
 *
 * One tab per score leads (a Web Lock): it holds the socket, carries out every tab's edits and undos, and writes the
 * replica, whole, in one IndexedDB transaction before it answers, shows or sends anything. The other tabs follow over
 * a BroadcastChannel: they send their edits and undos to the leader and take the state it shares. When the leader goes,
 * the next tab in line takes the lock, reads the replica back and reconnects. Each tab has its own undo history in the
 * replica, kept by tab id, so a reload (the same id) undoes what it did before.
 *
 * Three services, each with its browser layer: `ReplicaStore` (IndexedDB), `Tabs` (locks and the channel; one tab
 * alone where there are none) and `Socket` (the WebSocket). Tests swap in their own.
 */
import {
  Context,
  Deferred,
  Effect,
  Layer,
  Option,
  Queue,
  Schema,
  Stream,
  SubscriptionRef,
} from "effect";
import type { Scope } from "effect";
import {
  Direction,
  Dropped,
  edit,
  fresh,
  initial,
  Link,
  next,
  receive,
  settle,
  State,
  statusOf,
  undoOrRedo,
  view,
} from "./client.ts";
import type { Settled, SyncStatus, Undone } from "./client.ts";
import { Doc, Op } from "./core.ts";
import { ClientMessage, ServerMessage } from "./protocol.ts";

/** What a browser keeps of a score: the client state, and the id it is known by to the server. */
export const Saved = Schema.Struct({ client: Schema.String, state: State });
export type Saved = typeof Saved.Type;

/** A store with nothing in it, in memory: where there is no IndexedDB, and in tests. */
const memory = () => {
  const kept = new Map<string, Saved>();

  return ReplicaStore.of({
    load: (scoreId) => Effect.sync(() => Option.fromNullishOr(kept.get(scoreId))),
    save: (scoreId, saved) => Effect.sync(() => void kept.set(scoreId, saved)),
    remove: (scoreId) => Effect.sync(() => void kept.delete(scoreId)),
  });
};

/** What version 2 kept, per score, as JSON text: the pending edits, and the doc and seq they were made on. */
const V2Pending = Schema.fromJsonString(Schema.Array(Schema.Struct({ id: Schema.String, op: Op })));
const V2Confirmed = Schema.fromJsonString(Schema.Struct({ seq: Schema.Int, doc: Doc }));

/**
 * Where the replica of each score lives: IndexedDB database `tab-sync`, version 3, object store `replicas` keyed by
 * score id, one `Saved` per score, written whole in one transaction. Opening it moves what version 2 kept over (its
 * `pending` and `confirmed` stores; its `view` store, a copy of the page, is dropped). In memory where there is no
 * IndexedDB.
 */
export class ReplicaStore extends Context.Service<
  ReplicaStore,
  {
    readonly load: (scoreId: string) => Effect.Effect<Option.Option<Saved>>;
    /** Resolves once the transaction is committed. */
    readonly save: (scoreId: string, saved: Saved) => Effect.Effect<void>;
    /** Forgets a score's replica. */
    readonly remove: (scoreId: string) => Effect.Effect<void>;
  }
>()("tab-sync/ReplicaStore") {
  static readonly memory = Layer.sync(ReplicaStore, memory);

  static readonly layer = Layer.effect(
    ReplicaStore,
    Effect.gen(function* () {
      const db =
        typeof indexedDB === "undefined"
          ? undefined
          : yield* Effect.callback<IDBDatabase | undefined>((resume) => {
              const request = indexedDB.open("tab-sync", 3);

              request.onupgradeneeded = () => {
                const database = request.result;
                const upgrade = request.transaction;
                const replicas = database.objectStoreNames.contains("replicas")
                  ? upgrade?.objectStore("replicas")
                  : database.createObjectStore("replicas");
                const drop = () => {
                  for (const old of ["pending", "confirmed", "view"]) {
                    if (database.objectStoreNames.contains(old)) {
                      database.deleteObjectStore(old);
                    }
                  }
                };

                if (
                  upgrade === null ||
                  replicas === undefined ||
                  !database.objectStoreNames.contains("pending") ||
                  !database.objectStoreNames.contains("confirmed")
                ) {
                  drop();
                  return;
                }
                const pendingKeys = upgrade.objectStore("pending").getAllKeys();
                const pendingValues = upgrade.objectStore("pending").getAll();
                const confirmedKeys = upgrade.objectStore("confirmed").getAllKeys();
                const confirmedValues = upgrade.objectStore("confirmed").getAll();

                // Requests in one transaction finish in order: the last one's success sees all four.
                confirmedValues.onsuccess = () => {
                  const scores = new Map<string, { pending?: unknown; confirmed?: unknown }>();

                  pendingKeys.result.forEach((key, n) =>
                    scores.set(String(key), { pending: pendingValues.result[n] }),
                  );
                  confirmedKeys.result.forEach((key, n) =>
                    scores.set(String(key), {
                      ...scores.get(String(key)),
                      confirmed: confirmedValues.result[n],
                    }),
                  );
                  for (const [scoreId, kept] of scores) {
                    const confirmed = Schema.decodeUnknownOption(V2Confirmed)(kept.confirmed);
                    const pending = Option.getOrElse(
                      Schema.decodeUnknownOption(V2Pending)(kept.pending),
                      () => [],
                    );

                    replicas.put(
                      Schema.encodeSync(Saved)({
                        client: crypto.randomUUID(),
                        state: {
                          ...initial(),
                          confirmed: Option.isSome(confirmed)
                            ? confirmed.value.doc
                            : initial().confirmed,
                          seq: Option.isSome(confirmed) ? confirmed.value.seq : -1,
                          // Made by a tab of version 2, which had no tab ids: every tab hears if one is dropped.
                          pending: pending.map((each) => ({ ...each, tab: "" })),
                        },
                      }),
                      scoreId,
                    );
                  }
                  drop();
                };
              };
              request.onsuccess = () => {
                // A newer page wants the database: this one lets go, and its reads and writes fail from then on.
                request.result.onversionchange = () => request.result.close();
                resume(Effect.succeed(request.result));
              };
              request.onerror = () => resume(Effect.succeed(undefined));
            });

      if (db === undefined) {
        return memory();
      }

      return ReplicaStore.of({
        load: (scoreId) =>
          Effect.callback<Option.Option<Saved>>((resume) => {
            const request = db
              .transaction("replicas", "readonly")
              .objectStore("replicas")
              .get(scoreId);

            request.onsuccess = () =>
              resume(Effect.succeed(Schema.decodeUnknownOption(Saved)(request.result)));
            request.onerror = () => resume(Effect.succeed(Option.none()));
            // A database a newer page took over throws.
          }).pipe(Effect.catchDefect(() => Effect.succeed(Option.none()))),
        save: (scoreId, saved) =>
          Effect.callback<void>((resume) => {
            const transaction = db.transaction("replicas", "readwrite");

            transaction.objectStore("replicas").put(Schema.encodeSync(Saved)(saved), scoreId);
            transaction.oncomplete = () => resume(Effect.void);
            // A failed write is not retried: the next change writes the whole replica again.
            transaction.onerror = () => resume(Effect.void);
            transaction.onabort = () => resume(Effect.void);
          }).pipe(Effect.catchDefect(() => Effect.void)),
        remove: (scoreId) =>
          Effect.callback<void>((resume) => {
            const transaction = db.transaction("replicas", "readwrite");

            transaction.objectStore("replicas").delete(scoreId);
            transaction.oncomplete = () => resume(Effect.void);
            transaction.onerror = () => resume(Effect.void);
            transaction.onabort = () => resume(Effect.void);
          }).pipe(Effect.catchDefect(() => Effect.void)),
      });
    }),
  );
}

/** A tab's edit or undo, sent to the leader tab, which carries it out once (by `id`) and answers. */
export const Request = Schema.Union([
  Schema.TaggedStruct("Edit", {
    id: Schema.String,
    tab: Schema.String,
    base: Doc,
    edits: Schema.Array(Schema.Struct({ id: Schema.String, op: Op })),
    group: Schema.UndefinedOr(Schema.Finite),
  }),
  Schema.TaggedStruct("Undo", { id: Schema.String, tab: Schema.String, direction: Direction }),
]);
export type Request = typeof Request.Type;

/** What the tabs of a score say to each other. */
export const TabMessage = Schema.Union([
  ...Request.members,
  /** A tab joined; the leader answers with `Shared`. */
  Schema.TaggedStruct("Hello", {}),
  /** A tab took the lead; the others send it the requests it has not answered. */
  Schema.TaggedStruct("Leader", {}),
  /** The leader's state and socket, after each change. */
  Schema.TaggedStruct("Shared", { state: State, link: Link }),
  Schema.TaggedStruct("Answer", { id: Schema.String, done: Schema.Boolean, skipped: Schema.Int }),
  Schema.TaggedStruct("Lost", { dropped: Schema.Array(Dropped) }),
]);
export type TabMessage = typeof TabMessage.Type;

/** A tab's line to the others: `post` reaches every other tab on it, `messages` are theirs. */
export interface Channel {
  readonly post: (message: TabMessage) => Effect.Effect<void>;
  readonly messages: Stream.Stream<TabMessage>;
}

/**
 * The tabs of one browser: locks, which one tab holds at a time, and channels between them. In the browser, Web Locks
 * (`navigator.locks`) and `BroadcastChannel`; where either is missing, one tab alone, which every lock is granted.
 */
export class Tabs extends Context.Service<
  Tabs,
  {
    /** Waits for the lock `name`, and holds it until the scope closes. */
    readonly lead: (name: string) => Effect.Effect<void, never, Scope.Scope>;
    /** Takes the lock `name` if no tab holds it, and holds it until the scope closes; false if one does. */
    readonly hold: (name: string) => Effect.Effect<boolean, never, Scope.Scope>;
    /** Joins channel `name`. Messages posted after this are kept until read. */
    readonly join: (name: string) => Effect.Effect<Channel, never, Scope.Scope>;
  }
>()("tab-sync/Tabs") {
  static readonly single = Layer.succeed(
    Tabs,
    Tabs.of({
      lead: () => Effect.void,
      hold: () => Effect.succeed(true),
      join: () => Effect.succeed({ post: () => Effect.void, messages: Stream.never }),
    }),
  );

  static readonly layer =
    typeof navigator === "undefined" ||
    !("locks" in navigator) ||
    typeof BroadcastChannel === "undefined"
      ? Tabs.single
      : Layer.succeed(
          Tabs,
          Tabs.of({
            lead: (name) =>
              Effect.gen(function* () {
                const controller = new AbortController();
                let release: (() => void) | undefined;

                yield* Effect.addFinalizer(() =>
                  Effect.sync(() => {
                    controller.abort();
                    release?.();
                  }),
                );
                yield* Effect.callback<void>((resume) => {
                  navigator.locks
                    .request(
                      `tab-sync:${name}`,
                      { signal: controller.signal },
                      () =>
                        new Promise<void>((done) => {
                          release = done;
                          resume(Effect.void);
                        }),
                    )
                    // Aborted: the scope closed while it waited.
                    .catch(() => undefined);
                });
              }),
            hold: (name) =>
              Effect.gen(function* () {
                let release: (() => void) | undefined;

                yield* Effect.addFinalizer(() => Effect.sync(() => release?.()));

                return yield* Effect.callback<boolean>((resume) => {
                  navigator.locks
                    .request(`tab-sync:${name}`, { ifAvailable: true }, (lock) =>
                      lock === null
                        ? resume(Effect.succeed(false))
                        : new Promise<void>((done) => {
                            release = done;
                            resume(Effect.succeed(true));
                          }),
                    )
                    .catch(() => resume(Effect.succeed(false)));
                });
              }),
            join: (name) =>
              Effect.gen(function* () {
                const channel = yield* Effect.acquireRelease(
                  Effect.sync(() => new BroadcastChannel(`tab-sync:${name}`)),
                  (channel) => Effect.sync(() => channel.close()),
                );
                const messages = yield* Queue.unbounded<TabMessage>();

                channel.onmessage = (event) => {
                  const message = Schema.decodeUnknownOption(TabMessage)(event.data);

                  if (Option.isSome(message)) {
                    Queue.offerUnsafe(messages, message.value);
                  }
                };

                return {
                  post: (message) =>
                    Effect.sync(() => channel.postMessage(Schema.encodeSync(TabMessage)(message))),
                  messages: Stream.fromQueue(messages),
                };
              }),
          }),
        );
}

/** What a socket says: it opened (and `send` now reaches the server), or the server sent a message. */
export type SocketEvent =
  | { readonly _tag: "Opened"; readonly send: (message: ClientMessage) => void }
  | { readonly _tag: "Received"; readonly message: ServerMessage };

/** The WebSocket to a score's room. */
export class Socket extends Context.Service<
  Socket,
  {
    /** Opens a socket to `url`: its events, ending when it closes. The socket closes when the stream is done with. */
    readonly open: (url: string) => Stream.Stream<SocketEvent>;
  }
>()("tab-sync/Socket") {
  static readonly layer = Layer.succeed(
    Socket,
    Socket.of({
      open: (url) =>
        Stream.callback<SocketEvent>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const ws = new WebSocket(url);
              // The browser going offline drops the socket at once: a dead connection can stay open, or closing,
              // for minutes, and the edits made meanwhile should show as offline, not as on their way.
              const drop = () => {
                removeEventListener("offline", drop);
                ws.onclose = null;
                ws.onmessage = null;
                ws.close();
                Queue.endUnsafe(queue);
              };

              ws.onopen = () =>
                Queue.offerUnsafe(queue, {
                  _tag: "Opened",
                  send: (message) =>
                    ws.send(Schema.encodeSync(Schema.fromJsonString(ClientMessage))(message)),
                });
              ws.onmessage = (event) => {
                const message =
                  typeof event.data === "string"
                    ? Schema.decodeUnknownOption(Schema.fromJsonString(ServerMessage))(event.data)
                    : Option.none();

                if (Option.isSome(message)) {
                  Queue.offerUnsafe(queue, { _tag: "Received", message: message.value });
                }
              };
              ws.onerror = () => ws.close();
              ws.onclose = drop;
              addEventListener("offline", drop);

              return { ws, drop };
            }),
            ({ ws, drop }) =>
              Effect.sync(() => {
                removeEventListener("offline", drop);
                ws.onclose = null;
                ws.close();
              }),
          ),
        ),
    }),
  );
}

/** The browser's store, tabs and socket. */
export const ReplicaLive = Layer.mergeAll(ReplicaStore.layer, Tabs.layer, Socket.layer);

export interface Connection {
  /** The tab's id in the replica: the one asked for, unless another tab has it (a duplicated tab copies it). */
  readonly tab: string;
  /**
   * The doc to show, on each change, from the replica as this browser last had it on: the server's doc with the edits
   * not confirmed yet on it. `made` counts this tab's `submit`s and `undo`s since `connect`. Nothing until there is
   * a doc: a score this browser never had waits for the server.
   */
  readonly view: Stream.Stream<{ readonly doc: Doc; readonly made: number }>;
  /** This tab's edits that did not make it. */
  readonly dropped: Stream.Stream<Dropped>;
  /** How the connection is (see `statusOf`), and whether this tab holds it or another tab does. */
  readonly status: Stream.Stream<{ readonly status: SyncStatus; readonly leader: boolean }>;
  /**
   * Makes edits, made on `base` (see `edit`), and resolves once the replica with them is saved: they are sent, and
   * sent again after a reconnect, a reload or a new leader, until the server answers. Edits of one `group` undo as one
   * step.
   */
  readonly submit: (base: Doc, ops: ReadonlyArray<Op>, group?: number) => Effect.Effect<void>;
  /** Takes this tab's last edit back, or makes the last one taken back again, and sends that. */
  readonly undo: (direction: Direction) => Effect.Effect<Omit<Undone, "state">>;
}

/** What the leader tab carries out, in order: a tab's request, or a message from the server. */
type Work =
  | { readonly _tag: "Request"; readonly request: Request }
  | { readonly _tag: "Received"; readonly message: ServerMessage };

/**
 * Opens score `scoreId`'s replica in this tab, as tab `tab` (a new id when undefined), and keeps it in step with the
 * room at `url`. The view comes from the saved replica at once, online or not. If this tab leads, it opens a WebSocket
 * and keeps it open: after a drop it reconnects with a backoff, saying the last seq it saw (`since`) so the server
 * sends the ops it missed before the Snapshot, rebases the pending edits over what others did and sends them again.
 * The connection ends with the scope, and the lead passes to the next tab.
 *
 * With no `url` there is no server: the replica is the score. A score this browser never had starts as one empty
 * measure in standard tuning, the leader makes each edit final at once (see `settle`), and `settled` is told of
 * them, saved before the edit is answered, to keep a log of them.
 */
export const connect = Effect.fn("tab-sync.connect")(function* (options: {
  readonly url: string | undefined;
  readonly scoreId: string;
  readonly tab: string | undefined;
  readonly settled?: (settled: ReadonlyArray<Settled>) => Effect.Effect<void>;
}) {
  const store = yield* ReplicaStore;
  const tabs = yield* Tabs;
  const socket = yield* Socket;
  const loaded = yield* store.load(options.scoreId);
  const blank: State =
    options.url === undefined
      ? {
          ...initial(),
          seq: 0,
          confirmed: { measures: ["q r |"], tuning: ["E", "B", "G", "D", "A", "E"] },
        }
      : initial();
  const kept = Option.filter(loaded, ({ state: { seq } }) => seq >= 0 || options.url !== undefined);
  const saved = Option.getOrElse(kept, () => ({ client: crypto.randomUUID(), state: blank }));
  // The tab's own history, unless another tab holds it; else the one a closed tab left, used last first; else a new one.
  const candidates = [
    ...(options.tab === undefined ? [] : [options.tab]),
    ...Object.keys(saved.state.tabs).reverse(),
    crypto.randomUUID(),
  ];
  let tab = "";

  for (const each of candidates) {
    if (yield* tabs.hold(`${options.scoreId}:tab:${each}`)) {
      tab = each;
      break;
    }
  }
  let client = saved.client;
  const start = saved.state.tabs[tab]?.made ?? 0;
  const state = yield* SubscriptionRef.make<State>({ ...saved.state, sent: undefined });
  const link = yield* SubscriptionRef.make<Link>("connecting");
  const leading = yield* SubscriptionRef.make(false);
  const failed = yield* Queue.unbounded<Dropped>();
  const work = yield* Queue.unbounded<Work>();
  const channel = yield* tabs.join(options.scoreId);
  // This tab's requests the leader has not answered: sent again to a new leader, or carried out here on taking the lead.
  const outbox = new Map<
    string,
    { readonly request: Request; readonly answer: Deferred.Deferred<Answer> }
  >();
  let send: ((message: ClientMessage) => void) | undefined;
  let attempt = 0;

  const share = Effect.gen(function* () {
    yield* channel.post({
      _tag: "Shared",
      state: yield* SubscriptionRef.get(state),
      link: yield* SubscriptionRef.get(link),
    });
  });

  // The leader's loop: carries out what came in since the last turn, saves the replica, and only then answers, shares
  // and sends. A tab that closes mid-turn has answered nothing it did not save.
  const serve = Effect.gen(function* () {
    while (true) {
      const batch = yield* Queue.takeAll(work);
      const before = yield* SubscriptionRef.get(state);
      let current = before;
      const answers: Array<Answer & { readonly id: string }> = [];
      const dropped: Array<Dropped> = [];

      for (const each of batch) {
        if (each._tag === "Received") {
          const received = receive(current, each.message);

          current = received.state;
          dropped.push(...received.dropped);
          if (each.message._tag === "Snapshot") {
            attempt = 0;
          }
          continue;
        }
        const { request } = each;
        const history = current.tabs[request.tab] ?? fresh;

        // Carried out before, by this tab or a leader before it: answered again, and not made twice.
        if (history.answered.includes(request.id)) {
          answers.push({ id: request.id, done: false, skipped: 0 });
          continue;
        }
        const done: Undone =
          request._tag === "Edit"
            ? {
                state: edit(current, request.tab, request.base, request.edits, request.group),
                done: true,
                skipped: 0,
              }
            : undoOrRedo(current, request.tab, request.direction, request.id);
        const own = done.state.tabs[request.tab] ?? fresh;

        current = {
          ...done.state,
          tabs: {
            ...done.state.tabs,
            [request.tab]: { ...own, answered: [...own.answered, request.id].slice(-32) },
          },
        };
        answers.push({ id: request.id, done: done.done, skipped: done.skipped });
      }
      if (options.url === undefined) {
        const final = settle(current);

        current = final.state;
        if (final.settled.length > 0) {
          yield* options.settled?.(final.settled) ?? Effect.void;
        }
      }
      const sending = send === undefined ? { state: current, submit: undefined } : next(current);

      if (current !== before) {
        yield* store.save(options.scoreId, { client, state: current });
      }
      yield* SubscriptionRef.set(state, sending.state);
      yield* share;
      if (dropped.length > 0) {
        yield* channel.post({ _tag: "Lost", dropped });
        yield* Queue.offerAll(
          failed,
          dropped.filter((each) => each.tab === tab || each.tab === ""),
        );
      }
      for (const { id, ...answer } of answers) {
        const mine = outbox.get(id);

        if (mine === undefined) {
          yield* channel.post({ _tag: "Answer", id, ...answer });
        } else {
          outbox.delete(id);
          yield* Deferred.succeed(mine.answer, answer);
        }
      }
      if (sending.submit !== undefined) {
        send?.(sending.submit);
      }
    }
  });

  const setLink = (to: Link) => Effect.andThen(SubscriptionRef.set(link, to), share);

  const session = (url: string) =>
    Effect.gen(function* () {
      const { seq } = yield* SubscriptionRef.get(state);
      const target = new URL(url);

      target.searchParams.set("client", client);
      if (seq >= 0) {
        target.searchParams.set("since", String(seq));
      }
      yield* socket.open(target.href).pipe(
        Stream.runForEach((event) =>
          event._tag === "Opened"
            ? Effect.andThen(
                Effect.sync(() => {
                  send = event.send;
                }),
                setLink("open"),
              )
            : Queue.offer(work, { _tag: "Received", message: event.message }),
        ),
      );
      send = undefined;
      yield* setLink("closed");
    });

  const lead = Effect.gen(function* () {
    yield* tabs.lead(options.scoreId);
    // The replica as the last leader saved it: everything it answered, shared or sent.
    const reloaded = yield* store.load(options.scoreId);

    if (Option.isSome(reloaded)) {
      client = reloaded.value.client;
      yield* SubscriptionRef.set(state, { ...reloaded.value.state, sent: undefined });
    }
    yield* Effect.sync(() => {
      Effect.runSync(SubscriptionRef.set(leading, true));
      for (const { request } of outbox.values()) {
        Queue.offerUnsafe(work, { _tag: "Request", request });
      }
    });
    yield* channel.post({ _tag: "Leader" });
    const { url } = options;

    if (url === undefined) {
      yield* SubscriptionRef.set(link, "open");
      yield* share;
      return yield* serve;
    }
    yield* share;
    yield* Effect.all(
      [
        serve,
        Effect.gen(function* () {
          while (true) {
            yield* session(url);
            // The backoff, cut short when the browser is back online.
            yield* Effect.raceFirst(
              Effect.sleep(Math.min(30_000, 250 * 2 ** attempt++)),
              Effect.callback<void>((resume) => {
                const online = () => resume(Effect.void);

                addEventListener("online", online, { once: true });

                return Effect.sync(() => removeEventListener("online", online));
              }),
            );
          }
        }),
      ],
      { concurrency: 2, discard: true },
    );
  });

  yield* channel.messages.pipe(
    Stream.runForEach((message) =>
      Effect.gen(function* () {
        const leader = yield* SubscriptionRef.get(leading);

        switch (message._tag) {
          case "Edit":
          case "Undo":
            return leader
              ? yield* Queue.offer(work, { _tag: "Request", request: message })
              : undefined;
          case "Hello":
            return leader ? yield* share : undefined;
          case "Shared":
            if (!leader) {
              yield* SubscriptionRef.set(state, message.state);
              yield* SubscriptionRef.set(link, message.link);
            }
            return;
          case "Answer": {
            const mine = outbox.get(message.id);

            if (mine !== undefined) {
              outbox.delete(message.id);
              yield* Deferred.succeed(mine.answer, {
                done: message.done,
                skipped: message.skipped,
              });
            }
            return;
          }
          case "Lost":
            return yield* Queue.offerAll(
              failed,
              message.dropped.filter((each) => each.tab === tab || each.tab === ""),
            );
          case "Leader":
            for (const { request } of outbox.values()) {
              yield* channel.post(request);
            }
        }
      }),
    ),
    Effect.forkScoped,
  );
  yield* channel.post({ _tag: "Hello" });
  // The lock is the lead's own: it passes on only once the socket is closed.
  yield* Effect.forkScoped(Effect.scoped(lead));

  const ask = (request: Request) =>
    Effect.gen(function* () {
      const answer = yield* Deferred.make<Answer>();

      outbox.set(request.id, { request, answer });
      if (yield* SubscriptionRef.get(leading)) {
        yield* Queue.offer(work, { _tag: "Request", request });
      } else {
        yield* channel.post(request);
      }

      return yield* Deferred.await(answer);
    });

  const connection: Connection = {
    tab,
    view: SubscriptionRef.changes(state).pipe(
      Stream.filter(({ seq }) => seq >= 0),
      Stream.map((current) => ({
        doc: view(current),
        made: (current.tabs[tab]?.made ?? 0) - start,
      })),
      Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
    ),
    dropped: Stream.fromQueue(failed),
    status: Stream.zipLatestAll(
      SubscriptionRef.changes(state),
      SubscriptionRef.changes(link),
      SubscriptionRef.changes(leading),
    ).pipe(
      Stream.map(([current, open, leader]) => ({ status: statusOf(current, open), leader })),
      Stream.changesWith((a, b) => a.status === b.status && a.leader === b.leader),
    ),
    submit: (base, ops, group) =>
      Effect.asVoid(
        ask({
          _tag: "Edit",
          id: crypto.randomUUID(),
          tab,
          base,
          edits: ops.map((op) => ({ id: crypto.randomUUID(), op })),
          group,
        }),
      ),
    undo: (direction) => ask({ _tag: "Undo", id: crypto.randomUUID(), tab, direction }),
  };

  return connection;
});

/** The leader's answer to a request: for an undo, whether a step was taken back and how many were passed over. */
type Answer = Omit<Undone, "state">;
