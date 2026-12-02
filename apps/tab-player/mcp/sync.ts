// Synced scores: the score lives in a tab-sync Durable Object and the tools read and edit it over HTTP. See ../AGENTS.md.
import { nameOf, tuningPitches } from "@svjeez/tab";
import { Effect, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { diffOps, Doc } from "tab-sync/core";
import type { Op } from "tab-sync/core";
import { Applied, Rejected } from "tab-sync/protocol";

const Stored = Schema.Struct({ seq: Schema.Int, doc: Doc });

/** The server turned an op down: the doc moved under it, or the op does not apply. */
export class SyncRejected extends Schema.TaggedError<
  SyncRejected,
  { readonly brand: unique symbol }
>()("SyncRejected", { message: Schema.String }) {}

/** What the read tools need of a doc, in the page's `Snapshot` shape (no selection: nothing is selected in a score). */
export const stateOf = (doc: Doc) => ({
  score: doc.measures.join("\n"),
  tuning: doc.tuning,
  open: tuningPitches(doc.tuning).map((pitch) => nameOf(pitch)),
  selection: null,
  selectionMeasures: null,
  selectionText: null,
  measures: doc.measures.length,
});

const at = (url: string, score: string) => `${url}/scores/${encodeURIComponent(score)}`;

/** A client of the sync Worker at `url`, which holds scores by id. With a `token` (a personal access token) it acts as that user. */
export const makeSync = (url: string, token?: string) =>
  Effect.gen(function* () {
    const http = token
      ? HttpClient.mapRequest(yield* HttpClient.HttpClient, HttpClientRequest.bearerToken(token))
      : yield* HttpClient.HttpClient;
    const client = `mcp-${crypto.randomUUID().slice(0, 8)}`;

    /** The doc and the seq it is at. */
    const load = (score: string) =>
      http
        .get(at(url, score))
        .pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Stored)),
        );

    /** Submits `op` made on the doc as of `base`: Applied (200) or Rejected (422). */
    const submit = (score: string, base: number, op: Op) =>
      HttpClientRequest.post(`${at(url, score)}/ops?client=${client}`).pipe(
        HttpClientRequest.bodyJsonUnsafe({ _tag: "Submit", id: crypto.randomUUID(), base, op }),
        http.execute,
        Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Union([Applied, Rejected]))),
      );

    /**
     * Reads the doc, asks `change` for the doc it should become and submits the ops between the two, all at the seq it
     * read. If the server rejects one the doc moved: it reads again and tries once more, then fails with the reason.
     */
    const edit = <E extends { readonly _tag: string }, R>(
      score: string,
      change: (doc: Doc) => Effect.Effect<Doc, E, R>,
    ) =>
      Effect.gen(function* () {
        const { seq, doc } = yield* load(score);
        const after = yield* change(doc);

        for (const op of diffOps(doc, after)) {
          const reply = yield* submit(score, seq, op);

          if (reply._tag === "Rejected") {
            return yield* new SyncRejected({
              message: `The server rejected the edit: ${reply.reason}`,
            });
          }
        }

        return { before: doc, after };
      }).pipe(Effect.retry({ times: 1, while: (error) => error._tag === "SyncRejected" }));

    return { load, edit };
  });

export type Sync = Effect.Success<ReturnType<typeof makeSync>>;
