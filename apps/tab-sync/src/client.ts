/**
 * A client of a score's Durable Object. The state machine is pure: `local` makes an edit, `receive` takes what the
 * server sent, `next` says what to send, `undoOrRedo` takes this client's own last edit back or again. `connect` runs
 * it over a WebSocket, and keeps what must survive a reload in `OfflineStore`.
 *
 * Edits are sent one at a time: the oldest unconfirmed one, with the seq the client had seen. So the server only ever
 * rebases an op over edits that came from others, and the rest wait, rebased by `receive` over each Applied from
 * others, until their turn.
 *
 * Undo is selective: it takes back only this client's edits. Each edit leaves a step on the undo stack, the ops that
 * invert it, and every later change to the view (an edit from anyone, an undo) rebases the steps with `transform`, so
 * a step always applies to the view as it is now. Undoing applies the top step as a new edit; one that others' edits
 * have made a no-op is passed over.
 */
import { Context, Effect, Layer, Option, Queue, Schema, Stream, SubscriptionRef } from "effect";
import { apply, diffOps, Doc, invert, Op, transform } from "./core.ts";
import { ClientMessage, ServerMessage } from "./protocol.ts";
import type { Submit } from "./protocol.ts";

export interface Pending {
  readonly id: string;
  readonly op: Op;
}

/**
 * One of this client's edits as ops that take it back (on the undo stack) or make it again (on redo), in the order
 * they apply, on the view as it is now. `group` is the typing burst it belongs to: the edits of one burst make one step.
 * A step whose ops others' edits removed is empty.
 */
export interface Step {
  readonly ops: ReadonlyArray<Op>;
  readonly group: number | undefined;
}

export interface State {
  /** The server's doc as of `seq`. */
  readonly confirmed: Doc;
  /** The last server seq seen; -1 before the first Snapshot. */
  readonly seq: number;
  /** Edits made here that the server has not confirmed, oldest first. */
  readonly pending: ReadonlyArray<Pending>;
  /** The id of the pending edit sent on this connection, if any. */
  readonly sent: string | undefined;
  /** This client's edits, newest last, to take back. */
  readonly undo: ReadonlyArray<Step>;
  /** Steps taken back, newest last, to make again. A new edit clears them. */
  readonly redo: ReadonlyArray<Step>;
  /** How many times `edit` ran. A view carries it, so the page can tell one made before its last edit was in. */
  readonly made: number;
}

/** An edit that did not make it, and why. */
export interface Dropped {
  readonly id: string;
  readonly op: Op;
  readonly reason: string;
}

export const Direction = Schema.Literals(["undo", "redo"]);
export type Direction = typeof Direction.Type;

export const SyncStatus = Schema.Literals(["connecting", "synced", "syncing", "offline"]);
export type SyncStatus = typeof SyncStatus.Type;

/** The socket: not yet opened for the first time, open, or closed (and being reopened after a backoff). */
export type Link = "connecting" | "open" | "closed";

/** What the client reports: from its socket and its state alone. */
export const statusOf = (state: State, link: Link): SyncStatus =>
  link === "closed"
    ? "offline"
    : link === "connecting" || state.seq < 0
      ? "connecting"
      : state.pending.length > 0
        ? "syncing"
        : "synced";

/** The doc and seq as of the last server message a previous visit saw, as `OfflineStore` keeps them. */
export interface Confirmed {
  readonly seq: number;
  readonly doc: Doc;
}

export const initial = (
  pending: ReadonlyArray<Pending> = [],
  saved: Confirmed = { seq: -1, doc: { measures: [], tuning: [] } },
): State => ({
  confirmed: saved.doc,
  seq: saved.seq,
  pending,
  sent: undefined,
  undo: [],
  redo: [],
  made: 0,
});

/** What the client shows: the server's doc with the pending edits on it, in order, skipping any that do not apply. */
export const view = (state: State): Doc => {
  let doc = state.confirmed;

  for (const { op } of state.pending) {
    const applied = apply(doc, op);

    if (applied.ok) {
      doc = applied.doc;
    }
  }

  return doc;
};

/**
 * `steps` rebased past `op`, which just changed the view they apply to: each op of a step over `op`, and `op` over
 * that op before the next, since the next applies after it. An op that `transform` drops leaves its step. When `op`
 * is someone else's (`theirs`), a step op it clashes with leaves too, so undo never takes back what others changed
 * since: a tuning, or measures that `op` removed some of.
 */
const rebase = (steps: ReadonlyArray<Step>, op: Op, theirs: boolean): ReadonlyArray<Step> =>
  steps.map((step) => {
    let over: Op | undefined = op;
    const ops: Array<Op> = [];

    for (const each of step.ops) {
      const clash =
        theirs &&
        over !== undefined &&
        (each._tag === "SetTuning" || over._tag === "SetTuning"
          ? each._tag === over._tag
          : each.count > 0 &&
            over.from < each.from + each.count &&
            over.from + over.count > each.from);
      const moved = over === undefined ? each : clash ? undefined : transform(each, over);

      if (moved !== undefined) {
        ops.push(moved);
      }
      over = over && transform(over, each);
    }

    return { ...step, ops };
  });

/**
 * Makes an edit here. Its inverse goes on the undo stack, merged into the top step when both are of one `group`
 * (a typing burst), and the redo stack is cleared.
 */
export const local = (state: State, id: string, op: Op, group?: number): State => {
  const before = view(state);
  const applied = apply(before, op);
  const pending = [...state.pending, { id, op }];

  // The view passes over it, as it does any pending edit that does not apply; there is nothing to undo.
  if (!applied.ok) {
    return { ...state, pending };
  }
  const inverse = invert(before, op, applied.doc);
  const top = state.undo.at(-1);

  if (top === undefined || group === undefined || top.group !== group) {
    return {
      ...state,
      pending,
      undo: [...rebase(state.undo, op, false), { ops: inverse, group }],
      redo: [],
    };
  }
  // The top step's ops apply after the inverse, so they stay as they are. Typing in one measure replaces what the
  // step's first op writes: the two make one op.
  const [head, ...tail] = top.ops;
  const last = inverse.at(-1);
  const ops =
    head?._tag === "ReplaceMeasures" &&
    last?._tag === "ReplaceMeasures" &&
    head.from <= last.from &&
    last.from + last.lines.length <= head.from + head.count
      ? [
          ...inverse.slice(0, -1),
          { ...head, count: head.count - last.lines.length + last.count },
          ...tail,
        ]
      : [...inverse, ...top.ops];

  return {
    ...state,
    pending,
    undo: [...rebase(state.undo.slice(0, -1), op, false), { ops, group }],
    redo: [],
  };
};

/**
 * Makes the page's edits here: `edits`, made one after another on `base`, the doc the page last took from the view.
 * When the view has moved on since (others' edits came in while the page held text of its own), each is first
 * rebased over the difference, so it lands on the measures it was made on. One edit that the difference already
 * removed is not made. Counts one in `made`.
 */
export const edit = (
  state: State,
  base: Doc,
  edits: ReadonlyArray<Pending>,
  group?: number,
): State => {
  let next = state;
  let before = base;

  for (const { id, op } of edits) {
    let moved: Op | undefined = op;

    for (const each of diffOps(before, view(next))) {
      moved = moved && transform(moved, each);
    }
    const made = apply(before, op);

    before = made.ok ? made.doc : before;
    next = moved === undefined ? next : local(next, id, moved, group);
  }

  return { ...next, made: state.made + 1 };
};

export interface Undone {
  readonly state: State;
  /** Whether a step was taken back (or made again). */
  readonly done: boolean;
  /** Steps passed over on the way: others' edits had already taken them back, or they no longer apply. */
  readonly skipped: number;
}

/**
 * Takes this client's last edit back (`undo`) or makes the last one taken back again (`redo`): the top step's ops,
 * rebased over everything since, become new pending edits, `${id}:0`, `${id}:1`..., and their inverse goes on the
 * other stack. A step that changes nothing or does not apply is passed over and counted in `skipped`.
 */
export const undoOrRedo = (state: State, direction: Direction, id: string): Undone => {
  const other = direction === "undo" ? "redo" : "undo";
  const current = view(state);
  let stack = state[direction];
  let skipped = 0;

  for (let step = stack.at(-1); step !== undefined; step = stack.at(-1)) {
    stack = stack.slice(0, -1);
    let doc: Doc | undefined = current;
    const back: Array<ReadonlyArray<Op>> = [];

    for (const op of step.ops) {
      const applied: ReturnType<typeof apply> | undefined = doc && apply(doc, op);

      back.unshift(applied?.ok && doc ? invert(doc, op, applied.doc) : []);
      doc = applied?.ok ? applied.doc : undefined;
    }
    if (doc === undefined || JSON.stringify(doc) === JSON.stringify(current)) {
      skipped++;
      continue;
    }
    let rest = stack;
    let others = state[other];

    for (const op of step.ops) {
      rest = rebase(rest, op, false);
      others = rebase(others, op, false);
    }

    return {
      state: {
        ...state,
        pending: [...state.pending, ...step.ops.map((op, n) => ({ id: `${id}:${n}`, op }))],
        undo: direction === "undo" ? rest : [...others, { ops: back.flat(), group: undefined }],
        redo: direction === "redo" ? rest : [...others, { ops: back.flat(), group: undefined }],
      },
      done: true,
      skipped,
    };
  }

  return {
    state: {
      ...state,
      undo: direction === "undo" ? stack : state.undo,
      redo: direction === "redo" ? stack : state.redo,
    },
    done: false,
    skipped,
  };
};

export interface Sending {
  readonly state: State;
  readonly submit: typeof Submit.Type | undefined;
}

export interface Received {
  readonly state: State;
  readonly dropped: ReadonlyArray<Dropped>;
}

/** The Submit to send now, if the oldest pending edit is not on its way, and the state that notes it is. */
export const next = (state: State): Sending => {
  const head = state.pending[0];

  if (state.seq < 0 || head === undefined || state.sent === head.id) {
    return { state, submit: undefined };
  }

  return {
    state: { ...state, sent: head.id },
    submit: { _tag: "Submit", id: head.id, base: state.seq, op: head.op },
  };
};

/**
 * `pending`, made on `before`, rebased to land on `after`, which `ops` from others made of it. Under the first edit
 * that is `ops` themselves, transformed just as the server transforms them, since the edit may be on its way. Under
 * each later one it is the difference between the doc it was made on and the one it now lands on: `transform` is not
 * symmetric, so the ops rebased past an edit are not always what the docs say. `over` is what changed under the
 * view, for the undo steps.
 */
const rebasePending = (
  pending: ReadonlyArray<Pending>,
  before: Doc,
  after: Doc,
  ops: ReadonlyArray<Op>,
) => {
  const dropped: Array<Dropped> = [];
  const rebased: Array<Pending> = [];
  let made = before;
  let landed = after;
  let over = ops;

  for (const edit of pending) {
    let moved: Op | undefined = edit.op;

    for (const op of over) {
      moved = moved && transform(moved, op);
    }
    if (moved === undefined) {
      dropped.push({ id: edit.id, op: edit.op, reason: "superseded by another edit" });
    } else {
      rebased.push({ id: edit.id, op: moved });
    }
    const onMade = apply(made, edit.op);
    const onLanded = moved && apply(landed, moved);

    made = onMade.ok ? onMade.doc : made;
    landed = onLanded?.ok ? onLanded.doc : landed;
    over = diffOps(made, landed);
  }

  return { pending: rebased, dropped, over };
};

/**
 * Takes a message from the server. Edits that are gone from the pending list because of it are in `dropped`. The undo
 * and redo steps are rebased over the change to the view: what others did as it lands after the pending edits, or,
 * for a Rejected, the difference between the views.
 *
 * A Snapshot after the first is a reconnect. The server sends the ops missed while the socket was down first, as
 * Applied, when it still can; then the Snapshot is the doc the client already has. Otherwise the difference between
 * the confirmed doc and the Snapshot's is what others did, and the pending edits are rebased over it.
 */
export const receive = (state: State, message: ServerMessage): Received => {
  if (message._tag === "Rejected") {
    const next: State = {
      ...state,
      pending: state.pending.filter(({ id }) => id !== message.id),
      sent: state.sent === message.id ? undefined : state.sent,
    };
    let { undo, redo } = next;

    // A Rejected takes back this client's own edit.
    for (const op of diffOps(view(state), view(next))) {
      undo = rebase(undo, op, false);
      redo = rebase(redo, op, false);
    }

    return {
      state: { ...next, undo, redo },
      dropped: state.pending
        .filter(({ id }) => id === message.id)
        .map(({ id, op }) => ({ id, op, reason: message.reason })),
    };
  }
  if (message._tag === "Snapshot") {
    const taken: State = { ...state, confirmed: message.doc };
    // Before the first Snapshot the pending edits (kept from the last visit) were made on a doc this client does not
    // know: they are taken as made on this one.
    const rebased =
      state.seq < 0
        ? { pending: state.pending, dropped: [], over: diffOps(view(state), view(taken)) }
        : rebasePending(
            state.pending,
            state.confirmed,
            message.doc,
            diffOps(state.confirmed, message.doc),
          );
    let { undo, redo } = state;

    for (const op of rebased.over) {
      undo = rebase(undo, op, true);
      redo = rebase(redo, op, true);
    }

    return {
      // The pending edits are sent again; `sent` is per connection.
      state: {
        ...taken,
        seq: message.seq,
        pending: rebased.pending,
        sent: undefined,
        undo,
        redo,
      },
      dropped: rebased.dropped,
    };
  }
  const mine = state.pending.some(({ id }) => id === message.id);
  const rest = state.pending.filter(({ id }) => id !== message.id);
  const sent = state.sent === message.id ? undefined : state.sent;

  // Already in the Snapshot, as a resent edit's answer is.
  if (message.seq <= state.seq) {
    return { state: { ...state, pending: rest, sent }, dropped: [] };
  }
  // The socket delivers in order, so a gap is a bug on the server; wait for the next Snapshot.
  if (message.seq > state.seq + 1) {
    return { state, dropped: [] };
  }
  const applied = apply(state.confirmed, message.op);
  const confirmed = applied.ok ? applied.doc : state.confirmed;

  if (mine) {
    return { state: { ...state, confirmed, seq: message.seq, pending: rest, sent }, dropped: [] };
  }
  const rebased = rebasePending(rest, state.confirmed, confirmed, [message.op]);
  let { undo, redo } = state;

  for (const op of rebased.over) {
    undo = rebase(undo, op, true);
    redo = rebase(redo, op, true);
  }

  return {
    state: {
      ...state,
      confirmed,
      seq: message.seq,
      pending: rebased.pending,
      sent: rebased.pending.some(({ id }) => id === sent) ? sent : undefined,
      undo,
      redo,
    },
    dropped: rebased.dropped,
  };
};

/** Pending edits as `OfflineStore` keeps them, so they survive a reload. */
const Persisted = Schema.fromJsonString(Schema.Array(Schema.Struct({ id: Schema.String, op: Op })));

/** The confirmed doc and its seq as `OfflineStore` keeps them: what the pending edits were made on. */
const PersistedConfirmed = Schema.fromJsonString(Schema.Struct({ seq: Schema.Int, doc: Doc }));

/** One IndexedDB request in its own transaction; a failed one reads as nothing. */
const run = (
  database: IDBDatabase,
  kept: Kept,
  mode: IDBTransactionMode,
  start: (objects: IDBObjectStore) => IDBRequest,
) =>
  Effect.callback<unknown>((resume) => {
    const request = start(database.transaction(kept, mode).objectStore(kept));

    request.onsuccess = () => resume(Effect.succeed(request.result));
    request.onerror = () => resume(Effect.succeed(undefined));
  });

/** What `OfflineStore` keeps for a score: its pending edits, the doc and seq they sit on, or the last doc a page showed. */
export type Kept = "pending" | "confirmed" | "view";

/**
 * Where a client keeps, per score id, what must survive a reload, as JSON text: IndexedDB (database `tab-sync`, one
 * object store per `Kept`), or a Map where there is no IndexedDB, as in tests. An entry an older version left in
 * localStorage (`tab-sync:<id>` for pending edits, `tab-player:doc:<id>` for the view) moves over on its first read.
 */
export class OfflineStore extends Context.Service<
  OfflineStore,
  {
    readonly get: (kept: Kept, scoreId: string) => Effect.Effect<string | undefined>;
    readonly set: (kept: Kept, scoreId: string, json: string) => Effect.Effect<void>;
  }
>()("tab-sync/OfflineStore") {
  static readonly layer = Layer.effect(
    OfflineStore,
    Effect.gen(function* () {
      const db =
        typeof indexedDB === "undefined"
          ? undefined
          : yield* Effect.callback<IDBDatabase | undefined>((resume) => {
              const request = indexedDB.open("tab-sync", 2);

              request.onupgradeneeded = () => {
                for (const kept of ["pending", "confirmed", "view"] satisfies Array<Kept>) {
                  if (!request.result.objectStoreNames.contains(kept)) {
                    request.result.createObjectStore(kept);
                  }
                }
              };
              request.onsuccess = () => resume(Effect.succeed(request.result));
              request.onerror = () => resume(Effect.succeed(undefined));
            });
      const memory = new Map<string, string>();
      const read = (kept: Kept, scoreId: string) =>
        db === undefined
          ? Effect.sync(() => memory.get(`${kept}:${scoreId}`))
          : Effect.map(
              run(db, kept, "readonly", (objects) => objects.get(scoreId)),
              (value) => (typeof value === "string" ? value : undefined),
            );
      const write = (kept: Kept, scoreId: string, json: string) =>
        db === undefined
          ? Effect.sync(() => void memory.set(`${kept}:${scoreId}`, json))
          : Effect.asVoid(run(db, kept, "readwrite", (objects) => objects.put(json, scoreId)));

      return OfflineStore.of({
        get: (kept, scoreId) =>
          Effect.gen(function* () {
            const stored = yield* read(kept, scoreId);

            if (
              stored !== undefined ||
              kept === "confirmed" ||
              typeof localStorage === "undefined"
            ) {
              return stored;
            }
            const legacyKey =
              kept === "pending" ? `tab-sync:${scoreId}` : `tab-player:doc:${scoreId}`;
            const legacy = localStorage.getItem(legacyKey);

            if (legacy === null) {
              return undefined;
            }
            yield* write(kept, scoreId, legacy);
            localStorage.removeItem(legacyKey);

            return legacy;
          }),
        set: write,
      });
    }),
  );
}

export interface Connection {
  /**
   * The doc to show, on each change: the server's with this client's pending edits on it, and how many `submit`s
   * it has (`State.made`). Starts at the first Snapshot.
   */
  readonly view: Stream.Stream<{ readonly doc: Doc; readonly made: number }>;
  /** Edits that did not make it. */
  readonly dropped: Stream.Stream<Dropped>;
  /** How the connection is, on each change: connecting until the first Snapshot, then synced, syncing while edits wait for the server, offline while the socket is down. */
  readonly status: Stream.Stream<SyncStatus>;
  /**
   * Makes edits here, made on `base` (see `edit`), and sends them. Each is kept, and sent after a reconnect, until
   * the server answers. Edits of one `group` undo as one step.
   */
  readonly submit: (base: Doc, ops: ReadonlyArray<Op>, group?: number) => Effect.Effect<void>;
  /** Takes this client's last edit back, or makes the last one taken back again, and sends that. */
  readonly undo: (direction: Direction) => Effect.Effect<Omit<Undone, "state">>;
}

/**
 * Opens a WebSocket to a score's Durable Object at `url` as `clientId`, and keeps it open: after a drop it reconnects
 * with a backoff, saying the last seq it saw (`since`) so the server sends the ops it missed before the Snapshot,
 * rebases the pending edits over what others did and sends them again. They persist in `OfflineStore` under
 * `scoreId`, with the confirmed doc and seq they were made on: after a reload the client starts from those, says
 * that `since`, and the pending edits are rebased over what others did meanwhile, not taken as made on the Snapshot. The connection ends with the scope.
 */
export const connect = Effect.fn("tab-sync.connect")(function* (options: {
  readonly url: string;
  readonly scoreId: string;
  readonly clientId: string;
}) {
  const store = yield* OfflineStore;
  const stored = yield* store.get("pending", options.scoreId);
  const restored =
    stored === undefined
      ? []
      : Option.getOrElse(Schema.decodeUnknownOption(Persisted)(stored), () => []);
  const saved = yield* store.get("confirmed", options.scoreId);
  const confirmed =
    saved === undefined ? undefined : Schema.decodeUnknownOption(PersistedConfirmed)(saved);
  const state = yield* SubscriptionRef.make(
    initial(
      restored,
      confirmed === undefined || Option.isNone(confirmed) ? undefined : confirmed.value,
    ),
  );
  const link = yield* SubscriptionRef.make<Link>("connecting");
  const inbox = yield* Queue.unbounded<string>();
  const failed = yield* Queue.unbounded<Dropped>();
  let socket: WebSocket | undefined;
  let attempt = 0;

  const flush = Effect.gen(function* () {
    const open = socket;

    if (open?.readyState !== WebSocket.OPEN) {
      return;
    }
    const submit = yield* SubscriptionRef.modify(state, (current) => {
      const sending = next(current);

      return [sending.submit, sending.state];
    });

    if (submit !== undefined) {
      open.send(Schema.encodeSync(Schema.fromJsonString(ClientMessage))(submit));
    }
  });

  yield* Stream.fromQueue(inbox).pipe(
    Stream.runForEach((text) =>
      Effect.gen(function* () {
        const message = Schema.decodeUnknownOption(Schema.fromJsonString(ServerMessage))(text);

        if (Option.isNone(message)) {
          return;
        }
        if (message.value._tag === "Snapshot") {
          attempt = 0;
        }
        const dropped = yield* SubscriptionRef.modify(state, (current) => {
          const received = receive(current, message.value);

          return [received.dropped, received.state];
        });

        yield* Queue.offerAll(failed, dropped);
        yield* flush;
      }),
    ),
    Effect.forkScoped,
  );

  // Pending first: a reload between the two writes then resends an edit the server has (answered with its Applied)
  // rather than losing one.
  let written: State | undefined;

  yield* SubscriptionRef.changes(state).pipe(
    Stream.runForEach((current) =>
      Effect.gen(function* () {
        if (current.pending !== written?.pending) {
          yield* store.set(
            "pending",
            options.scoreId,
            Schema.encodeSync(Persisted)(current.pending),
          );
        }
        if (
          current.seq >= 0 &&
          (current.seq !== written?.seq || current.confirmed !== written.confirmed)
        ) {
          yield* store.set(
            "confirmed",
            options.scoreId,
            Schema.encodeSync(PersistedConfirmed)({ seq: current.seq, doc: current.confirmed }),
          );
        }
        written = current;
      }),
    ),
    Effect.forkScoped,
  );

  const session = Effect.gen(function* () {
    const { seq } = yield* SubscriptionRef.get(state);
    const target = new URL(options.url);

    target.searchParams.set("client", options.clientId);
    if (seq >= 0) {
      target.searchParams.set("since", String(seq));
    }
    yield* Effect.callback<void>((resume) => {
      const ws = new WebSocket(target.href);

      ws.onopen = () => {
        socket = ws;
        Effect.runSync(SubscriptionRef.set(link, "open"));
      };
      ws.onmessage = (event) => {
        if (typeof event.data === "string") {
          Queue.offerUnsafe(inbox, event.data);
        }
      };
      // The browser going offline drops the socket at once: a dead connection can stay open, or closing, for
      // minutes, and the edits made meanwhile should show as offline, not as on their way.
      const drop = () => {
        removeEventListener("offline", drop);
        ws.onclose = null;
        ws.onmessage = null;
        ws.close();
        socket = undefined;
        Effect.runSync(SubscriptionRef.set(link, "closed"));
        resume(Effect.void);
      };

      ws.onerror = () => ws.close();
      ws.onclose = drop;
      addEventListener("offline", drop);

      return Effect.sync(() => {
        removeEventListener("offline", drop);
        ws.onclose = null;
        ws.close();
        socket = undefined;
      });
    });
  });

  yield* Effect.gen(function* () {
    while (true) {
      yield* session;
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
  }).pipe(Effect.forkScoped);

  const connection: Connection = {
    view: SubscriptionRef.changes(state).pipe(
      Stream.filter(({ seq }) => seq >= 0),
      Stream.map((current) => ({ doc: view(current), made: current.made })),
      Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
    ),
    dropped: Stream.fromQueue(failed),
    status: Stream.zipLatest(SubscriptionRef.changes(state), SubscriptionRef.changes(link)).pipe(
      Stream.map(([current, open]) => statusOf(current, open)),
      Stream.changes,
    ),
    submit: (base, ops, group) =>
      SubscriptionRef.update(state, (current) =>
        edit(
          current,
          base,
          ops.map((op) => ({ id: crypto.randomUUID(), op })),
          group,
        ),
      ).pipe(Effect.andThen(flush)),
    undo: (direction) =>
      SubscriptionRef.modify(state, (current) => {
        const { state: after, ...result } = undoOrRedo(current, direction, crypto.randomUUID());

        return [result, after];
      }).pipe(Effect.tap(() => flush)),
  };

  return connection;
});
