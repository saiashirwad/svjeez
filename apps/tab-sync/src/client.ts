/**
 * A client of a score's Durable Object. The state machine is pure: `local` makes an edit, `receive` takes what the
 * server sent, `next` says what to send. `connect` runs it over a WebSocket.
 *
 * Edits are sent one at a time: the oldest unconfirmed one, with the seq the client had seen. So the server only ever
 * rebases an op over edits that came from others, and the rest wait, rebased by `receive` over each Applied from
 * others, until their turn.
 */
import { Effect, Option, Queue, Schema, Stream, SubscriptionRef } from "effect";
import { apply, Op, transform } from "./core.ts";
import type { Doc } from "./core.ts";
import { ClientMessage, ServerMessage } from "./protocol.ts";
import type { Submit } from "./protocol.ts";

export interface Pending {
  readonly id: string;
  readonly op: Op;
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
}

/** An edit that did not make it, and why. */
export interface Dropped {
  readonly id: string;
  readonly op: Op;
  readonly reason: string;
}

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

export const initial = (pending: ReadonlyArray<Pending> = []): State => ({
  confirmed: { measures: [], tuning: [] },
  seq: -1,
  pending,
  sent: undefined,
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

/** Makes an edit here. */
export const local = (state: State, id: string, op: Op): State => ({
  ...state,
  pending: [...state.pending, { id, op }],
});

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

/** Takes a message from the server. Edits that are gone from the pending list because of it are in `dropped`. */
export const receive = (state: State, message: ServerMessage): Received => {
  if (message._tag === "Snapshot") {
    // The pending edits stay and are sent again; `sent` is per connection.
    return {
      state: { ...state, confirmed: message.doc, seq: message.seq, sent: undefined },
      dropped: [],
    };
  }
  if (message._tag === "Rejected") {
    const rejected = state.pending.find(({ id }) => id === message.id);

    return {
      state: {
        ...state,
        pending: state.pending.filter(({ id }) => id !== message.id),
        sent: state.sent === message.id ? undefined : state.sent,
      },
      dropped: rejected ? [{ id: rejected.id, op: rejected.op, reason: message.reason }] : [],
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
  const dropped: Array<Dropped> = [];
  const pending: Array<Pending> = [];

  for (const edit of rest) {
    const moved = transform(edit.op, message.op);

    if (moved === undefined) {
      dropped.push({ id: edit.id, op: edit.op, reason: "superseded by another edit" });
    } else {
      pending.push({ id: edit.id, op: moved });
    }
  }

  return {
    state: {
      confirmed,
      seq: message.seq,
      pending,
      sent: pending.some(({ id }) => id === sent) ? sent : undefined,
    },
    dropped,
  };
};

/** Pending edits as localStorage keeps them, so they survive a reload. A stand-in for IndexedDB. */
const Persisted = Schema.fromJsonString(Schema.Array(Schema.Struct({ id: Schema.String, op: Op })));

export interface Connection {
  /** The doc to show, on each change: the server's with this client's pending edits on it. Starts at the first Snapshot. */
  readonly view: Stream.Stream<Doc>;
  /** Edits that did not make it. */
  readonly dropped: Stream.Stream<Dropped>;
  /** How the connection is, on each change: connecting until the first Snapshot, then synced, syncing while edits wait for the server, offline while the socket is down. */
  readonly status: Stream.Stream<SyncStatus>;
  /** Makes an edit here and sends it. It is kept, and sent after a reconnect, until the server answers. */
  readonly submit: (op: Op) => Effect.Effect<void>;
}

/**
 * Opens a WebSocket to a score's Durable Object at `url` as `clientId`, and keeps it open: after a drop it reconnects
 * with a backoff, takes the new Snapshot and sends the pending edits again. They persist in localStorage under
 * `scoreId` when there is one. The connection ends with the scope.
 */
export const connect = Effect.fn("tab-sync.connect")(function* (options: {
  readonly url: string;
  readonly scoreId: string;
  readonly clientId: string;
}) {
  const key = `tab-sync:${options.scoreId}`;
  const stored = typeof localStorage === "undefined" ? null : localStorage.getItem(key);
  const restored =
    stored === null
      ? []
      : Option.getOrElse(Schema.decodeUnknownOption(Persisted)(stored), () => []);
  const target = new URL(options.url);

  target.searchParams.set("client", options.clientId);

  const state = yield* SubscriptionRef.make(initial(restored));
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

  yield* SubscriptionRef.changes(state).pipe(
    Stream.runForEach(({ pending }) =>
      Effect.sync(() => {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(key, Schema.encodeSync(Persisted)(pending));
        }
      }),
    ),
    Effect.forkScoped,
  );

  const session = Effect.callback<void>((resume) => {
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
    ws.onerror = () => ws.close();
    ws.onclose = () => {
      socket = undefined;
      Effect.runSync(SubscriptionRef.set(link, "closed"));
      resume(Effect.void);
    };

    return Effect.sync(() => {
      ws.onclose = null;
      ws.close();
      socket = undefined;
    });
  });

  yield* Effect.gen(function* () {
    while (true) {
      yield* session;
      yield* Effect.sleep(Math.min(30_000, 250 * 2 ** attempt++));
    }
  }).pipe(Effect.forkScoped);

  const connection: Connection = {
    view: SubscriptionRef.changes(state).pipe(
      Stream.filter(({ seq }) => seq >= 0),
      Stream.map(view),
      Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
    ),
    dropped: Stream.fromQueue(failed),
    status: Stream.zipLatest(SubscriptionRef.changes(state), SubscriptionRef.changes(link)).pipe(
      Stream.map(([current, open]) => statusOf(current, open)),
      Stream.changes,
    ),
    submit: (op) =>
      SubscriptionRef.update(state, (current) => local(current, crypto.randomUUID(), op)).pipe(
        Effect.andThen(flush),
      ),
  };

  return connection;
});
