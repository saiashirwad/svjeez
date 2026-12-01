/** What crosses the WebSocket between a client and a score's Durable Object, as JSON. */
import { Schema } from "effect";
import { Doc, Op } from "./core.ts";

/** An edit, made on the doc as of server seq `base`. `id` is the client's own id for it. */
export const Submit = Schema.TaggedStruct("Submit", {
  id: Schema.String,
  base: Schema.Int,
  op: Op,
});
export const ClientMessage = Schema.Union([Submit]);
export type ClientMessage = typeof ClientMessage.Type;

export const Snapshot = Schema.TaggedStruct("Snapshot", { seq: Schema.Int, doc: Doc });
/** An op the server applied, as it applied it (after transform), and who sent it. */
export const Applied = Schema.TaggedStruct("Applied", {
  seq: Schema.Int,
  id: Schema.String,
  client: Schema.String,
  op: Op,
});
export const Rejected = Schema.TaggedStruct("Rejected", {
  id: Schema.String,
  reason: Schema.String,
});
export const ServerMessage = Schema.Union([Snapshot, Applied, Rejected]);
export type ServerMessage = typeof ServerMessage.Type;
