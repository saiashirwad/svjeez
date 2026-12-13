/** The library over HTTP: `LibraryApi` (model/protocol.ts) on the rooms. */
import { Effect, Result, Schema } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { newMeasureId, Piece, STANDARD } from "../model/piece.ts";
import { Invalid, TabPlayerApi } from "../model/protocol.ts";
import type { CreatePiece } from "../model/protocol.ts";
import { pieceFromChanges, pieceFromText } from "../model/text.ts";
import { Rooms } from "./rooms.ts";
import type { RoomState } from "./rooms.ts";

const decodePiece = Schema.decodeUnknownResult(Piece);
const LOG_PAGE = 100;

const summary = ({ piece, seq, updated }: RoomState) => ({
  id: piece.id,
  title: piece.title,
  measures: piece.measures.length,
  seq,
  updated,
});

/** The piece a `CreatePiece` asks for, with a new id, or why there is none. */
const pieceFor = (request: CreatePiece): Result.Result<Piece, Invalid> => {
  const options = {
    id: crypto.randomUUID(),
    ...(request.title !== undefined && { title: request.title }),
    ...(request.tuning !== undefined && { tuning: request.tuning }),
    ...(request.tempo !== undefined && { tempo: request.tempo }),
  };

  if (request._tag === "Blank") {
    const meter = request.meter ?? { beats: 4, unit: 4 };

    return Result.mapError(
      decodePiece({
        title: "Untitled",
        tuning: STANDARD,
        tempo: 100,
        ...options,
        meter,
        measures: [
          {
            id: newMeasureId(),
            beats: Array.from({ length: meter.beats }, () => ({
              duration: { value: meter.unit, dots: 0 },
              notes: [],
            })),
            harmony: [],
            keys: [],
          },
        ],
      }),
      (error) => new Invalid({ message: error.message }),
    );
  }
  return Result.mapError(
    (request._tag === "FromText" ? pieceFromText : pieceFromChanges)(request.text, options),
    (error) => new Invalid({ message: error.message }),
  );
};

export const LibraryHandlers = HttpApiBuilder.group(
  TabPlayerApi,
  "library",
  Effect.fn(function* (handlers) {
    const rooms = yield* Rooms;

    return handlers.handleAll({
      list: () => Effect.map(rooms.list, (pieces) => ({ pieces })),
      create: ({ payload }) =>
        Effect.fromResult(pieceFor(payload)).pipe(
          Effect.flatMap(rooms.create),
          Effect.map(summary),
        ),
      rename: ({ params, payload }) =>
        rooms
          .write(params.id, crypto.randomUUID(), { author: "you", tab: "library" }, () =>
            Result.succeed({
              ops: [{ _tag: "SetProps", title: payload.title }],
              group: crypto.randomUUID(),
            }),
          )
          .pipe(
            Effect.catchTag("OpRejected", () => Effect.void),
            Effect.andThen(rooms.open(params.id)),
            Effect.map(summary),
          ),
      remove: ({ params }) => rooms.remove(params.id),
      export: ({ params }) =>
        Effect.map(rooms.open(params.id), ({ piece, log, takes, drills, messages }) => ({
          format: "tab-player/piece@1" as const,
          piece,
          log,
          takes,
          drills,
          messages,
        })),
      import: ({ payload }) =>
        Effect.map(
          rooms.restore({ ...payload, piece: { ...payload.piece, id: crypto.randomUUID() } }),
          summary,
        ),
      log: ({ params, query }) =>
        Effect.map(rooms.open(params.id), ({ log }) => {
          const before = query.before ?? Number.POSITIVE_INFINITY;
          const limit = Math.max(1, Math.min(1000, query.limit ?? LOG_PAGE));
          const older = log.filter((entry) => entry.seq < before).toReversed();
          const entries = older.slice(0, limit);

          return {
            entries,
            next: older.length > limit ? (entries.at(-1)?.seq ?? null) : null,
          };
        }),
    });
  }),
);
