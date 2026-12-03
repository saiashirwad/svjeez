/**
 * The page's one connection to the server: a WebSocket for the piece it shows (see model/protocol.ts for the flow).
 * It keeps the replica (./replica.ts), sends the page's edits as they are made and again after a reconnect, and
 * streams the piece to show, the log and the passages to the page.
 */
import { Command } from "@effect/ui";
import { Context, Effect, Layer, Option, Queue, Schema, Stream } from "effect";
import { Socket } from "effect/socket";
import { LogEntry } from "../../model/log.ts";
import { Op } from "../../model/ops.ts";
import { Drill, Message, Take } from "../../model/passage.ts";
import { Piece } from "../../model/piece.ts";
import { Agent, ClientFrame, ClientMessage, ServerFrame } from "../../model/protocol.ts";
import { EMPTY, pieceOf, receive } from "./replica.ts";
import type { Replica } from "./replica.ts";

/** What the page shows of the piece: the server's with the page's own edits over it, and what is kept next to it. */
export const View = Schema.Struct({
  piece: Schema.NullOr(Piece),
  seq: Schema.Int,
  log: Schema.Array(LogEntry),
  takes: Schema.Array(Take),
  drills: Schema.Array(Drill),
  messages: Schema.Array(Message),
  agents: Schema.Array(Agent),
  /** The socket is open. */
  online: Schema.Boolean,
  /** Edits the server has not ordered yet. */
  waiting: Schema.Int,
});
export type View = typeof View.Type;

/** What the connection tells the page: a new view, or something to say to the person. */
export type Update =
  | { readonly _tag: "View"; readonly view: View }
  | { readonly _tag: "Notice"; readonly text: string };

const tabKey = "tab-player.tab";

/** This browser tab's id, kept for its reloads: undo and redo take back what this tab did. */
export const TAB: string = (() => {
  try {
    const kept = sessionStorage.getItem(tabKey);

    if (kept !== null) {
      return kept;
    }
    const made = crypto.randomUUID();
    sessionStorage.setItem(tabKey, made);

    return made;
  } catch {
    return crypto.randomUUID();
  }
})();

const decodeFrame = Schema.decodeUnknownOption(ServerFrame);
const encodeFrame = Schema.encodeSync(ClientFrame);

/** One gesture's ops: logged as one group under `label`, undone together. */
export interface Gesture {
  readonly label: string;
  readonly ops: ReadonlyArray<Op>;
}

export class Connection extends Context.Service<
  Connection,
  {
    /**
     * Connects to the piece `id` for as long as the stream runs, reconnecting with backoff, and streams what the page
     * should show. The page's pending edits are sent again after each reconnect.
     */
    readonly open: (id: string) => Stream.Stream<Update>;
    /** Applies a gesture at once and sends it; offline, it waits for the connection. */
    readonly submit: (gesture: Gesture) => Effect.Effect<void>;
    /** Sends anything else; false when offline, where it is not sent. */
    readonly send: (message: ClientMessage) => Effect.Effect<boolean>;
  }
>()("tab-player/Connection") {
  static readonly layer = Layer.effect(
    Connection,
    Effect.gen(function* () {
      const constructor = yield* Socket.WebSocketConstructor;
      let replica: Replica = EMPTY;
      let online = false;
      let write: ((message: ClientMessage) => Effect.Effect<void>) | undefined;
      let tell: ((update: Update) => void) | undefined;

      const view = (): View => ({
        piece: pieceOf(replica) ?? null,
        seq: replica.seq,
        log: replica.log,
        takes: replica.takes,
        drills: replica.drills,
        messages: replica.messages,
        agents: replica.agents,
        online,
        waiting: replica.pending.length,
      });
      const show = () => tell?.({ _tag: "View", view: view() });

      /** One connection, until it closes or fails. */
      const session = (id: string) =>
        Effect.scoped(
          Effect.gen(function* () {
            const url = new URL("/ws", location.href);
            url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
            const socket = yield* Socket.makeWebSocket(url.href, { openTimeout: "5 seconds" });
            const reader = yield* socket.reader;
            const writer = yield* socket.writer;
            const sendNow = (message: ClientMessage) =>
              writer.write(encodeFrame(message)).pipe(Effect.ignore);

            yield* sendNow({
              _tag: "Hello",
              piece: id,
              tab: TAB,
              ...(replica.piece !== undefined && { since: replica.seq }),
            });
            for (const pending of replica.pending) {
              yield* sendNow({ _tag: "Submit", ...pending, base: replica.seq });
            }
            write = sendNow;
            online = true;
            show();
            yield* Effect.addFinalizer(() =>
              Effect.sync(() => {
                write = undefined;
                online = false;
                show();
              }),
            );

            while (true) {
              const frames = yield* reader.pull;

              for (const frame of frames) {
                const message = decodeFrame(
                  typeof frame === "string" ? frame : new TextDecoder().decode(frame),
                );

                if (Option.isNone(message)) {
                  continue;
                }
                const received = receive(replica, message.value);
                replica = received.replica;

                if (received.notice !== undefined) {
                  tell?.({ _tag: "Notice", text: received.notice });
                }
                if (received.behind) {
                  yield* sendNow({ _tag: "Hello", piece: id, tab: TAB, since: replica.seq });
                }
              }
              show();
            }
          }),
        ).pipe(Effect.provideService(Socket.WebSocketConstructor, constructor));

      return Connection.of({
        open: (id) =>
          Stream.callback<Update>((queue) =>
            Effect.gen(function* () {
              replica = EMPTY;
              tell = (update) => Queue.offerUnsafe(queue, update);
              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  tell = undefined;
                }),
              );
              show();
              let tries = 0;

              yield* Effect.gen(function* () {
                const opened = Date.now();
                yield* Effect.ignore(session(id));
                // A connection that held for a while starts the backoff again.
                tries = Date.now() - opened > 10_000 ? 0 : tries + 1;
                yield* Effect.sleep(Math.min(10_000, 250 * 2 ** tries));
              }).pipe(Effect.forever, Effect.forkScoped);
            }),
          ),
        submit: ({ label, ops }) =>
          Effect.gen(function* () {
            const opId = crypto.randomUUID();
            const pending = { opId, group: opId, label, base: replica.seq, ops };
            replica = { ...replica, pending: [...replica.pending, pending] };
            show();

            if (write) {
              yield* write({ _tag: "Submit", ...pending });
            }
          }),
        send: (message) =>
          Effect.gen(function* () {
            if (!write) {
              return false;
            }
            yield* write(message);

            return true;
          }),
      });
    }),
  ).pipe(Layer.provide(Socket.layerWebSocketConstructorGlobal));
}

/** Sends a gesture's ops: the page shows them at once, and the server orders them. */
export class SubmitOps extends Command.Service<SubmitOps>()("connection/SubmitOps", {
  args: { label: Schema.String, ops: Schema.Array(Op) },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const connection = yield* Connection;

      return (gesture) => connection.submit(gesture);
    }),
  );
}

/** Sends one message to the server: undo, redo, a jump, a take kept, a drill, something said, the focus. */
export class SendMessage extends Command.Service<SendMessage>()("connection/SendMessage", {
  args: { message: ClientMessage },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const connection = yield* Connection;

      return ({ message }) => Effect.asVoid(connection.send(message));
    }),
  );
}

/** The connection and the Commands that use it. */
export const ConnectionLive = Layer.provideMerge(
  Layer.mergeAll(SubmitOps.layer, SendMessage.layer),
  Connection.layer,
);
