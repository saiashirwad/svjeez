import { diffOps, measuresOf } from "tab-sync/core";
import { Effect, Schema } from "effect";
import { LONG_SONG, TUNINGS, words } from "../doc/score.ts";
import { call, server } from "./api.ts";
import { bootstrapLocal } from "./local.ts";
import { Me, ScoreItem } from "./model.ts";
import { drain, requestOf } from "./queue.ts";

const Id = Schema.Struct({ id: Schema.String });

/**
 * Before a guest signs in, its library moves into the account. A library that is only the score `bootstrap` seeded,
 * with nothing on it but the seed's ops, is not worth moving: this answers its id (null if there is no such score).
 */
export const untouchedSeed = Effect.gen(function* () {
  const me = Schema.decodeUnknownOption(Me)((yield* call("GET", "/me")).data);
  const listed = Schema.decodeUnknownOption(Schema.Struct({ scores: Schema.Array(ScoreItem) }))(
    (yield* call("GET", "/scores")).data,
  );

  if (me._tag === "None" || !me.value.anonymous || listed._tag === "None") {
    return null;
  }
  const [only, ...others] = listed.value.scores;

  if (
    only === undefined ||
    others.length > 0 ||
    only.role !== "owner" ||
    only.title !== "Untitled"
  ) {
    return null;
  }
  const history = Schema.decodeUnknownOption(
    Schema.Struct({
      entries: Schema.Array(Schema.Struct({ client: Schema.String })),
      next: Schema.NullOr(Schema.Finite),
    }),
  )((yield* call("GET", `/scores/${only.id}/history?limit=200`)).data);

  if (
    history._tag === "None" ||
    history.value.next !== null ||
    history.value.entries.some(({ client }) => client !== "seed")
  ) {
    return null;
  }
  return only.id;
});

/**
 * What runs before the page mounts, so the sync connection finds a session: signs in as a guest if there is none, opens
 * a share link (`?share=`) by replacing it with `?score=`, and, with no score in the address, gives a library with
 * nothing in it a first score, once: `tab-player:seeded` in localStorage says this browser has had one, so a guest
 * that signing out made starts empty. The changes made offline (see `drain`) are sent
 * first, so a score made offline exists on the server before its connection asks for it. With no connection none
 * of the rest does anything: a session that cannot be checked is not replaced by a new guest. With no server (see
 * `server`) none of it happens: `bootstrapLocal` makes sure the library has a score and the address names one.
 */
export const bootstrap = Effect.gen(function* () {
  const query = new URLSearchParams(location.search);

  if (server() === undefined) {
    return yield* bootstrapLocal;
  }
  yield* drain((mutation) => {
    const { method, path, body } = requestOf(mutation);

    return call(method, path, body);
  });
  yield* call("GET", "/me");
  const token = query.get("share");

  if (token !== null) {
    const opened = yield* call("GET", `/share/${encodeURIComponent(token)}`);
    const score = Schema.decodeUnknownOption(Id)(opened.data);

    history.replaceState(
      null,
      "",
      score._tag === "Some" && opened.status === 200
        ? `?score=${encodeURIComponent(score.value.id)}`
        : "?link=bad",
    );

    return;
  }
  if (query.has("score")) {
    return;
  }
  const listed = yield* call("GET", "/scores");
  const scores = Schema.decodeUnknownOption(Schema.Struct({ scores: Schema.Array(ScoreItem) }))(
    listed.data,
  );

  if (
    scores._tag === "None" ||
    scores.value.scores.length > 0 ||
    localStorage.getItem("tab-player:seeded") !== null
  ) {
    return;
  }
  localStorage.setItem("tab-player:seeded", "1");
  const made = yield* call("POST", "/scores", { title: "Untitled" });
  const score = Schema.decodeUnknownOption(Id)(made.data);

  if (score._tag === "None") {
    return;
  }
  // The room starts as one empty measure; the song goes in as the ops that turn that into it.
  const fresh = yield* call("GET", `/scores/${score.value.id}`);
  const start = Schema.decodeUnknownOption(
    Schema.Struct({
      seq: Schema.Finite,
      doc: Schema.Struct({
        measures: Schema.Array(Schema.String),
        tuning: Schema.Array(Schema.String),
      }),
    }),
  )(fresh.data);

  if (start._tag === "Some") {
    const ops = diffOps(
      { measures: [...start.value.doc.measures], tuning: [...start.value.doc.tuning] },
      { measures: measuresOf(LONG_SONG), tuning: words(TUNINGS[0]?.notes ?? "") },
    );

    for (const [index, op] of ops.entries()) {
      yield* call("POST", `/scores/${score.value.id}/ops?client=seed`, {
        _tag: "Submit",
        id: `seed-${score.value.id}-${index}`,
        base: start.value.seq + index,
        op,
      });
    }
  }
  history.replaceState(null, "", `?score=${score.value.id}`);
}).pipe(Effect.ignore);
