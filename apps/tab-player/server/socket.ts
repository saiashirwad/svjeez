/**
 * The page's WebSocket, `/ws`, as model/protocol.ts describes it: `Hello` opens a piece and gets its `Snapshot`;
 * then the page's submissions, undo, redo, jumps and kept takes are logged through the rooms, and every change to
 * the piece comes back as it happens.
 */
import { Effect, Layer, PubSub, Result, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { Socket } from "effect/socket";
import { jumpTo, redoFor, undoFor } from "../model/log.ts";
import { OpRejected, rebase } from "../model/ops.ts";
import { keepTake } from "../model/passage.ts";
import { ClientFrame, ServerFrame } from "../model/protocol.ts";
import type { ClientMessage, ServerMessage } from "../model/protocol.ts";
import { Agents } from "./agents.ts";
import { Rooms } from "./rooms.ts";
import type { Plan, RoomState } from "./rooms.ts";

/** How much of the log a snapshot carries; the log route pages through the rest. */
const SNAPSHOT_LOG = 200;

const encodeFrame = Schema.encodeSync(ServerFrame);
const decodeFrame = Schema.decodeUnknownEffect(ClientFrame);

export const SocketRoute = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* HttpRouter.HttpRouter;
    const rooms = yield* Rooms;
    const agents = yield* Agents;

    yield* router.add(
      "GET",
      "/ws",
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const socket = yield* Effect.orDie(request.upgrade);
        const writer = yield* socket.writer;
        const send = (message: ServerMessage) =>
          writer.write(encodeFrame(message)).pipe(Effect.ignore);
        const changes = yield* PubSub.subscribe(rooms.events);
        /** The piece this socket shows and the page's tab id, after `Hello`; and the last seq it has. */
        let joined: { readonly piece: string; readonly tab: string } | undefined;
        let seq = 0;

        yield* Effect.forkScoped(
          Effect.forever(
            Effect.flatMap(PubSub.take(changes), ({ piece, message }) => {
              if (piece !== undefined && piece !== joined?.piece) {
                return Effect.void;
              }
              if (message._tag !== "Entries") {
                return send(message);
              }
              const entries = message.entries.filter((entry) => entry.seq > seq);
              seq = entries.at(-1)?.seq ?? seq;

              return entries.length === 0 ? Effect.void : send({ _tag: "Entries", entries });
            }),
          ),
        );

        /** Logs a write from this page, answering `Rejected` when it can't be, and a resent one's entries again. */
        const write = (
          piece: string,
          tab: string,
          opId: string,
          plan: (state: RoomState) => Result.Result<Plan, OpRejected>,
        ) =>
          rooms.write(piece, opId, { author: "you", tab }, plan).pipe(
            Effect.matchEffect({
              onFailure: (error) => send({ _tag: "Rejected", opId, reason: error.message }),
              onSuccess: ({ entries, fresh }) =>
                fresh ? Effect.void : send({ _tag: "Entries", entries }),
            }),
          );

        const respond = (message: ClientMessage) => {
          if (message._tag === "Hello") {
            return Effect.gen(function* () {
              yield* rooms.look(message.piece);
              const state = yield* rooms.open(message.piece);
              joined = { piece: message.piece, tab: message.tab };
              seq = state.seq;
              yield* send({
                _tag: "Snapshot",
                piece: state.piece,
                seq: state.seq,
                log: state.log.slice(-SNAPSHOT_LOG),
                takes: state.takes,
                drills: state.drills,
                messages: state.messages,
                agents: yield* agents.list,
              });
            }).pipe(Effect.catch((error) => send({ _tag: "Problem", message: error.message })));
          }
          if (joined === undefined) {
            return send({
              _tag: "Problem",
              message: "Send Hello first: which piece, from which tab.",
            });
          }
          const { piece, tab } = joined;

          switch (message._tag) {
            case "Submit":
              return write(piece, tab, message.opId, (state) => {
                if (message.base > state.seq) {
                  return Result.fail(
                    new OpRejected({
                      message: `Seq ${message.base} is ahead of the log (${state.seq}).`,
                    }),
                  );
                }
                const ops = rebase(
                  message.ops,
                  state.log.flatMap((entry) => (entry.seq > message.base ? [entry.op] : [])),
                );

                return ops.length === 0
                  ? Result.fail(
                      new OpRejected({ message: "The measures this edit was for are gone." }),
                    )
                  : Result.succeed({
                      ops,
                      group: message.group,
                      ...(message.label !== "" && { label: message.label }),
                    });
              });
            case "Undo":
            case "Redo":
              return write(piece, tab, message.opId, (state) => {
                const revert = (message._tag === "Undo" ? undoFor : redoFor)(state.log, tab);

                return revert === undefined
                  ? Result.fail(
                      new OpRejected({
                        message: message._tag === "Undo" ? "Nothing to undo." : "Nothing to redo.",
                      }),
                    )
                  : Result.succeed({
                      ops: revert.ops,
                      group: message.opId,
                      label: revert.label,
                      ...(revert.kind === "undo"
                        ? { undoes: revert.group }
                        : { redoes: revert.group }),
                    });
              });
            case "JumpTo":
              return write(piece, tab, message.opId, (state) =>
                message.seq < 0 || message.seq > state.seq
                  ? Result.fail(new OpRejected({ message: `There is no entry ${message.seq}.` }))
                  : Result.succeed({
                      ops: jumpTo(state.log, message.seq),
                      group: message.group,
                      label: `Went back to #${message.seq}`,
                    }),
              );
            case "KeepTake":
              return write(piece, tab, message.opId, (state) => {
                const take = state.takes.find((t) => t.id === message.take);

                return take === undefined
                  ? Result.fail(new OpRejected({ message: "That take was discarded." }))
                  : Result.map(keepTake(state.piece, take), ({ ops, label }) => ({
                      ops,
                      label,
                      group: message.group,
                    }));
              });
            case "DiscardTake":
              return rooms.discardTake(piece, message.take);
            case "SaveDrill":
              return rooms.saveDrill(piece, message.drill);
            case "DeleteDrill":
              return rooms.deleteDrill(piece, message.drill);
            case "Say":
              return Effect.gen(function* () {
                const said = {
                  id: message.id,
                  piece,
                  from: "you" as const,
                  text: message.text,
                  at: Date.now(),
                  ...(message.span !== undefined && { span: message.span }),
                };
                yield* rooms.say(piece, said);
                yield* agents.ask(said);
              });
            case "Focus":
              return rooms.look(piece, message.span);
          }
        };

        const pull = yield* Socket.readerString(socket);

        yield* Effect.forever(
          Effect.flatMap(pull, (frames) =>
            Effect.forEach(
              frames,
              (frame) =>
                decodeFrame(frame).pipe(
                  Effect.matchEffect({
                    onFailure: (error) => send({ _tag: "Problem", message: error.message }),
                    onSuccess: (message) =>
                      respond(message).pipe(
                        Effect.catch((error) => send({ _tag: "Problem", message: error.message })),
                      ),
                  }),
                ),
              { discard: true },
            ),
          ),
        ).pipe(Effect.ignore, Effect.interruptible);

        return HttpServerResponse.empty();
      }),
    );
  }),
);
