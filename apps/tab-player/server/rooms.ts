/**
 * The pieces open on the server. Each piece is a room: its piece, log, takes, drills and conversation in memory,
 * written through to the store. A piece's writes take turns (one permit per room), so the log has one order;
 * every change is published to the sockets showing that piece.
 */
import { Context, Effect, Layer, PubSub, Result, Semaphore } from "effect";
import { describe, record } from "../model/log.ts";
import type { LogEntry } from "../model/log.ts";
import { OpRejected } from "../model/ops.ts";
import type { Op } from "../model/ops.ts";
import type { Drill, Message, Take } from "../model/passage.ts";
import type { Piece, Span } from "../model/piece.ts";
import { PieceNotFound } from "../model/protocol.ts";
import type { PieceExport, ServerMessage } from "../model/protocol.ts";
import { pieceFromText } from "../model/text.ts";
import { DEMO, DEMO_TRIADS, DEMO_TUNING, DEMO_UPPER } from "./demo.ts";
import { Store } from "./store.ts";
import type { Listed } from "./store.ts";

/** A message for the sockets showing `piece`, or for every socket when it is undefined. */
export interface Broadcast {
  readonly piece: string | undefined;
  readonly message: ServerMessage;
}

/** A piece as the server holds it now. */
export interface RoomState {
  readonly piece: Piece;
  readonly seq: number;
  readonly updated: number;
  readonly log: ReadonlyArray<LogEntry>;
  readonly takes: ReadonlyArray<Take>;
  readonly drills: ReadonlyArray<Drill>;
  readonly messages: ReadonlyArray<Message>;
  /** The passage the person last selected in it, if any. */
  readonly focus: Span | undefined;
}

interface Room {
  state: RoomState;
  readonly lock: Semaphore.Semaphore;
}

/** Who writes: "you", "agent" or a name, from which page or agent connection (undo and redo go by it). */
export interface Writer {
  readonly author: string;
  readonly tab: string;
}

/** What a write logs, worked out on the piece as it is when the write gets its turn. */
export interface Plan {
  readonly ops: ReadonlyArray<Op>;
  readonly group: string;
  /** Defaults to what `describe` says of the ops. */
  readonly label?: string;
  readonly undoes?: string;
  readonly redoes?: string;
}

/** A write's entries, and whether they are new: a resent `opId` gets the entries it made the first time. */
export interface Written {
  readonly entries: ReadonlyArray<LogEntry>;
  readonly fresh: boolean;
}

export class Rooms extends Context.Service<
  Rooms,
  {
    /** Every change, for the sockets to pass on. */
    readonly events: PubSub.PubSub<Broadcast>;
    readonly list: Effect.Effect<ReadonlyArray<Listed>>;
    readonly open: (id: string) => Effect.Effect<RoomState, PieceNotFound>;
    /**
     * Logs ops on a piece, in its turn: `plan` sees the piece as it is then and says what to apply, or why not.
     * Nothing is applied when any op is refused, or when there are none.
     */
    readonly write: (
      id: string,
      opId: string,
      writer: Writer,
      plan: (state: RoomState) => Result.Result<Plan, OpRejected>,
    ) => Effect.Effect<Written, OpRejected | PieceNotFound>;
    /** Adds a piece to the library as it is, with an empty log. */
    readonly create: (piece: Piece) => Effect.Effect<RoomState>;
    readonly remove: (id: string) => Effect.Effect<void, PieceNotFound>;
    /** Adds a piece and everything kept with it, as a download has it, under the piece's id. */
    readonly restore: (saved: PieceExport) => Effect.Effect<RoomState>;
    readonly propose: (
      id: string,
      takes: ReadonlyArray<Take>,
    ) => Effect.Effect<void, PieceNotFound>;
    readonly discardTake: (id: string, take: string) => Effect.Effect<void, PieceNotFound>;
    readonly saveDrill: (id: string, drill: Drill) => Effect.Effect<void, PieceNotFound>;
    readonly deleteDrill: (id: string, drill: string) => Effect.Effect<void, PieceNotFound>;
    readonly say: (id: string, message: Message) => Effect.Effect<void, PieceNotFound>;
    /** The person opened a piece, or selected a passage in it (none for no selection). */
    readonly look: (id: string, focus?: Span | null) => Effect.Effect<void, PieceNotFound>;
    /** The piece the person looked at last, if any since the server started. */
    readonly current: Effect.Effect<string | undefined>;
  }
>()("tab-player/Rooms") {
  static readonly layer = Layer.effect(
    Rooms,
    Effect.gen(function* () {
      const store = yield* Store;
      const events = yield* PubSub.unbounded<Broadcast>();
      const rooms = new Map<string, Room>();
      let current: string | undefined;

      const roomOf = Effect.fnUntraced(function* (id: string) {
        const open = rooms.get(id);

        if (open) {
          return open;
        }
        const loaded = yield* store.load(id);

        if (!loaded) {
          return yield* new PieceNotFound({ message: `There is no piece "${id}".` });
        }
        const room = rooms.get(id) ?? {
          state: { ...loaded, focus: undefined },
          lock: Semaphore.makeUnsafe(1),
        };
        rooms.set(id, room);

        return room;
      });

      /** Changes a room's takes, drills or messages, keeps the change and sends the whole list. */
      const keep = Effect.fnUntraced(function* (
        id: string,
        change: (room: Room) => {
          readonly message: ServerMessage;
          readonly store: Effect.Effect<void>;
        },
      ) {
        const room = yield* roomOf(id);
        const { message, store: written } = change(room);

        yield* written;
        yield* PubSub.publish(events, { piece: id, message });
      });

      const create = (piece: Piece) =>
        Effect.gen(function* () {
          const updated = Date.now();
          yield* store.save({ piece, seq: 0, updated }, []);

          return {
            piece,
            seq: 0,
            updated,
            log: [],
            takes: [],
            drills: [],
            messages: [],
            focus: undefined,
          };
        });

      if ((yield* store.list).length === 0) {
        for (const [text, title] of [
          [DEMO, "Fusion study"],
          [DEMO_TRIADS, "Triad pairs"],
          [DEMO_UPPER, "Upper structures"],
        ] as const) {
          const demo = pieceFromText(text, { title, tempo: 96, tuning: DEMO_TUNING });

          if (Result.isSuccess(demo)) {
            yield* create(demo.success);
          }
        }
      }

      return Rooms.of({
        events,
        list: store.list,
        open: (id) => Effect.map(roomOf(id), (room) => room.state),
        write: (id, opId, writer, plan) =>
          Effect.flatMap(roomOf(id), (room) =>
            room.lock.withPermits(1)(
              Effect.gen(function* () {
                const state = room.state;
                const sent = state.log.filter((entry) => entry.opId === opId);

                if (sent.length > 0) {
                  return { entries: sent, fresh: false };
                }
                const planned = yield* Effect.fromResult(plan(state));

                if (planned.ops.length === 0) {
                  return yield* new OpRejected({ message: "Nothing to change." });
                }
                const at = Date.now();
                const done = yield* Effect.fromResult(
                  record(
                    state.piece,
                    state.seq,
                    {
                      opId,
                      author: writer.author,
                      tab: writer.tab,
                      group: planned.group,
                      label: planned.label ?? describe(state.piece, planned.ops),
                      at,
                      ...(planned.undoes !== undefined && { undoes: planned.undoes }),
                      ...(planned.redoes !== undefined && { redoes: planned.redoes }),
                    },
                    planned.ops,
                  ),
                );
                room.state = {
                  ...state,
                  piece: done.piece,
                  seq: state.seq + done.entries.length,
                  updated: at,
                  log: [...state.log, ...done.entries],
                };
                yield* store.save(room.state, done.entries);
                yield* PubSub.publish(events, {
                  piece: id,
                  message: { _tag: "Entries", entries: done.entries },
                });

                return { entries: done.entries, fresh: true };
              }),
            ),
          ),
        create,
        remove: (id) =>
          Effect.gen(function* () {
            yield* roomOf(id);
            rooms.delete(id);
            yield* store.remove(id);
            yield* PubSub.publish(events, {
              piece: id,
              message: { _tag: "Problem", message: "This piece was deleted." },
            });
          }),
        restore: (saved) =>
          Effect.gen(function* () {
            const id = saved.piece.id;
            const seq = saved.log.at(-1)?.seq ?? 0;
            const updated = saved.log.at(-1)?.at ?? Date.now();

            yield* store.save({ piece: saved.piece, seq, updated }, saved.log);
            for (const take of saved.takes) {
              yield* store.put("takes", id, take);
            }
            for (const drill of saved.drills) {
              yield* store.put("drills", id, drill);
            }
            for (const message of saved.messages) {
              yield* store.put("messages", id, { ...message, piece: id });
            }
            return (yield* roomOf(id)).state;
          }).pipe(Effect.orDie),
        propose: (id, takes) =>
          keep(id, (room) => {
            room.state = { ...room.state, takes: [...room.state.takes, ...takes] };

            return {
              message: { _tag: "Takes", takes: room.state.takes },
              store: Effect.forEach(takes, (take) => store.put("takes", id, take), {
                discard: true,
              }),
            };
          }),
        discardTake: (id, take) =>
          keep(id, (room) => {
            room.state = { ...room.state, takes: room.state.takes.filter((t) => t.id !== take) };

            return {
              message: { _tag: "Takes", takes: room.state.takes },
              store: store.drop("takes", id, take),
            };
          }),
        saveDrill: (id, drill) =>
          keep(id, (room) => {
            const drills = room.state.drills;
            room.state = {
              ...room.state,
              drills: drills.some((d) => d.id === drill.id)
                ? drills.map((d) => (d.id === drill.id ? drill : d))
                : [...drills, drill],
            };

            return {
              message: { _tag: "Drills", drills: room.state.drills },
              store: store.put("drills", id, drill),
            };
          }),
        deleteDrill: (id, drill) =>
          keep(id, (room) => {
            room.state = { ...room.state, drills: room.state.drills.filter((d) => d.id !== drill) };

            return {
              message: { _tag: "Drills", drills: room.state.drills },
              store: store.drop("drills", id, drill),
            };
          }),
        say: (id, message) =>
          keep(id, (room) => {
            room.state = { ...room.state, messages: [...room.state.messages, message] };

            return {
              message: { _tag: "Messages", messages: room.state.messages },
              store: store.put("messages", id, message),
            };
          }),
        look: (id, focus) =>
          Effect.map(roomOf(id), (room) => {
            current = id;
            if (focus !== undefined) {
              room.state = { ...room.state, focus: focus ?? undefined };
            }
          }),
        current: Effect.sync(() => current),
      });
    }),
  );
}
