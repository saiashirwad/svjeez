/**
 * What crosses the wire between the tab player's one server and its clients. The page holds one WebSocket
 * (`/ws`, JSON text frames of `ClientMessage` and `ServerMessage`) for the piece it shows, and calls the library's
 * HTTP API (`TabPlayerApi`, under `/api`). Agents reach the same server over MCP, which is not described here.
 *
 * The socket, in order:
 * 1. The page sends `Hello`. The server answers `Snapshot`: the piece at seq N, the log's tail, the passages and
 *    the agents connected. With `since` (the seq the page already has) and that seq still in the log, it may answer
 *    `Entries` after `since` instead.
 * 2. The page applies its own edits at once and sends each gesture as `Submit`, with the seq it was made at. The
 *    server rebases the ops over the entries after `base` (`rebase`), applies them (`record`) and broadcasts the
 *    new entries as `Entries` to every client, the sender included; or answers `Rejected` to the sender only. A
 *    resent `opId` is answered with the entries it already made.
 * 3. On `Entries` from others the page rebases its pending submissions over them (`rebase`); on its own it drops
 *    the pending one with that `opId`.
 * 4. `Undo`, `Redo`, `JumpTo` and `KeepTake` are worked out by the server from the log (`undoFor`, `redoFor`,
 *    `jumpTo`, `keepTake`) and logged like any submission, under the `tab` of `Hello`.
 * 5. Takes, drills and messages change as wholes: the server sends a piece's full list after any change.
 * 6. The page sends `Focus` whenever its selection changes, so agents know which passage the person means.
 */
import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api";
import { LogEntry } from "./log.ts";
import { Op } from "./ops.ts";
import { Drill, Message, Take, TakeId } from "./passage.ts";
import { Meter, Piece, Pitch, Span } from "./piece.ts";

// Client to server.

/** Opens a piece. `tab` is this page's own id (one per browser tab), which undo and redo go by. */
export const Hello = Schema.TaggedStruct("Hello", {
  piece: Schema.String,
  tab: Schema.String,
  since: Schema.optionalKey(Schema.Int),
});

/** One gesture's ops, made on the piece at seq `base`; logged as one group with this label. */
export const Submit = Schema.TaggedStruct("Submit", {
  opId: Schema.String,
  group: Schema.String,
  label: Schema.String,
  base: Schema.Int,
  ops: Schema.Array(Op).check(Schema.isMinLength(1)),
});

/** Undoes this tab's latest group, if any; `Rejected` with "Nothing to undo" otherwise. */
export const Undo = Schema.TaggedStruct("Undo", { opId: Schema.String });

/** Redoes this tab's latest undone group, if any. */
export const Redo = Schema.TaggedStruct("Redo", { opId: Schema.String });

/** Brings the piece back to how it was after entry `seq`, as one new undoable group. */
export const JumpTo = Schema.TaggedStruct("JumpTo", {
  opId: Schema.String,
  group: Schema.String,
  seq: Schema.Int,
});

/** Keeps a take: its ops are logged as one group, "Kept take ..."; the take stays until discarded. */
export const KeepTake = Schema.TaggedStruct("KeepTake", {
  opId: Schema.String,
  group: Schema.String,
  take: TakeId,
});

export const DiscardTake = Schema.TaggedStruct("DiscardTake", { take: TakeId });

/** Adds a drill, or replaces the one with its id. */
export const SaveDrill = Schema.TaggedStruct("SaveDrill", { drill: Drill });

export const DeleteDrill = Schema.TaggedStruct("DeleteDrill", { drill: Schema.String });

/** The person says something to the agents, about a span or the whole piece. `id` becomes the message's id. */
export const Say = Schema.TaggedStruct("Say", {
  id: Schema.String,
  text: Schema.String,
  span: Schema.optionalKey(Span),
});

/** The passage the person is looking at (their selection), or none: agents read it as the user's focus. */
export const Focus = Schema.TaggedStruct("Focus", { span: Schema.NullOr(Span) });

export const ClientMessage = Schema.Union([
  Hello,
  Submit,
  Undo,
  Redo,
  JumpTo,
  KeepTake,
  DiscardTake,
  SaveDrill,
  DeleteDrill,
  Say,
  Focus,
]);
export type ClientMessage = typeof ClientMessage.Type;

/** A client message as a WebSocket text frame. */
export const ClientFrame = Schema.fromJsonString(ClientMessage);

// Server to client.

/** An agent connected over MCP, and what it is looking at. */
export const Agent = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  /** ms since the epoch. */
  since: Schema.Finite,
  span: Schema.optionalKey(Span),
});
export type Agent = typeof Agent.Type;

/** Everything about a piece, at seq `seq`: the answer to `Hello`. `log` is its tail, oldest first (see the log route for more). */
export const Snapshot = Schema.TaggedStruct("Snapshot", {
  piece: Piece,
  seq: Schema.Int,
  log: Schema.Array(LogEntry),
  takes: Schema.Array(Take),
  drills: Schema.Array(Drill),
  messages: Schema.Array(Message),
  agents: Schema.Array(Agent),
});

/** New log entries, in seq order, from any client. */
export const Entries = Schema.TaggedStruct("Entries", { entries: Schema.Array(LogEntry) });

/** A submission (or undo, redo, jump, keep) the server did not apply, and why. Sent to its sender only. */
export const Rejected = Schema.TaggedStruct("Rejected", {
  opId: Schema.String,
  reason: Schema.String,
});

/** The piece's takes, all of them, after any change. */
export const Takes = Schema.TaggedStruct("Takes", { takes: Schema.Array(Take) });

export const Drills = Schema.TaggedStruct("Drills", { drills: Schema.Array(Drill) });

export const Messages = Schema.TaggedStruct("Messages", { messages: Schema.Array(Message) });

/** The agents connected now. */
export const Presence = Schema.TaggedStruct("Presence", { agents: Schema.Array(Agent) });

/** Something wrong outside any op: an unknown piece, a frame that doesn't decode, a deleted piece. */
export const Problem = Schema.TaggedStruct("Problem", { message: Schema.String });

export const ServerMessage = Schema.Union([
  Snapshot,
  Entries,
  Rejected,
  Takes,
  Drills,
  Messages,
  Presence,
  Problem,
]);
export type ServerMessage = typeof ServerMessage.Type;

/** A server message as a WebSocket text frame. */
export const ServerFrame = Schema.fromJsonString(ServerMessage);

// The library, over HTTP.

/** A piece in the library list. */
export const PieceSummary = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  measures: Schema.Int,
  /** The seq of its last log entry; 0 for none. */
  seq: Schema.Int,
  /** When it last changed, in ms since the epoch. */
  updated: Schema.Finite,
});
export type PieceSummary = typeof PieceSummary.Type;

export const PieceList = Schema.Struct({ pieces: Schema.Array(PieceSummary) });

const newFields = {
  title: Schema.optionalKey(Schema.String),
  tuning: Schema.optionalKey(Schema.Array(Pitch).check(Schema.isMinLength(1))),
  tempo: Schema.optionalKey(Schema.Finite),
};

/**
 * What a new piece starts from: one empty measure (a whole rest in the meter), tab text (`pieceFromText`), or a lead
 * sheet's changes (`pieceFromChanges`).
 */
export const CreatePiece = Schema.Union([
  Schema.TaggedStruct("Blank", { ...newFields, meter: Schema.optionalKey(Meter) }),
  Schema.TaggedStruct("FromText", { ...newFields, text: Schema.String }),
  Schema.TaggedStruct("FromChanges", { ...newFields, text: Schema.String }),
]);
export type CreatePiece = typeof CreatePiece.Type;

export const RenamePiece = Schema.Struct({ title: Schema.String });

/** One piece with everything kept next to it: a download, and what import reads back (as a new piece, with a new id). */
export const PieceExport = Schema.Struct({
  format: Schema.Literal("tab-player/piece@1"),
  piece: Piece,
  log: Schema.Array(LogEntry),
  takes: Schema.Array(Take),
  drills: Schema.Array(Drill),
  messages: Schema.Array(Message),
});
export type PieceExport = typeof PieceExport.Type;

/** A page of the log, newest first; `next` is the `before` that asks for the page after it, null at the start. */
export const LogPage = Schema.Struct({
  entries: Schema.Array(LogEntry),
  next: Schema.NullOr(Schema.Int),
});

export class PieceNotFound extends Schema.TaggedError<
  PieceNotFound,
  { readonly brand: unique symbol }
>()("PieceNotFound", { message: Schema.String }, { httpApiStatus: 404 }) {}

/** A request the server can't take, such as text that doesn't read or an export that doesn't decode. */
export class Invalid extends Schema.TaggedError<Invalid, { readonly brand: unique symbol }>()(
  "Invalid",
  { message: Schema.String },
  { httpApiStatus: 422 },
) {}

const byId = { id: Schema.String };

/** The library: list, create, rename, delete, export, import pieces, and read a piece's log by page. */
export class LibraryApi extends HttpApiGroup.make("library").add(
  HttpApiEndpoint.get("list", "/pieces", { success: PieceList }),
  HttpApiEndpoint.post("create", "/pieces", {
    payload: CreatePiece,
    success: PieceSummary,
    error: Invalid,
  }),
  HttpApiEndpoint.patch("rename", "/pieces/:id", {
    params: byId,
    payload: RenamePiece,
    success: PieceSummary,
    error: PieceNotFound,
  }),
  HttpApiEndpoint.delete("remove", "/pieces/:id", { params: byId, error: PieceNotFound }),
  HttpApiEndpoint.get("export", "/pieces/:id/export", {
    params: byId,
    success: PieceExport,
    error: PieceNotFound,
  }),
  HttpApiEndpoint.post("import", "/pieces/import", {
    payload: PieceExport,
    success: PieceSummary,
    error: Invalid,
  }),
  HttpApiEndpoint.get("log", "/pieces/:id/log", {
    params: byId,
    query: { before: Schema.optionalKey(Schema.Finite), limit: Schema.optionalKey(Schema.Finite) },
    success: LogPage,
    error: PieceNotFound,
  }),
) {}

/** The server's HTTP API, under `/api`. The WebSocket is at `/ws`, outside it. */
export class TabPlayerApi extends HttpApi.make("tab-player").add(LibraryApi).prefix("/api") {}
