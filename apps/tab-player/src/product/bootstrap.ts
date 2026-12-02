import { diffOps, measuresOf } from "tab-sync/core";
import { Effect, Schema } from "effect";
import { LONG_SONG, TUNINGS, words } from "../doc/score.ts";
import { call } from "./api.ts";
import { ScoreItem } from "./model.ts";

const Id = Schema.Struct({ id: Schema.String });

/**
 * What runs before the page mounts, so the sync connection finds a session: signs in as a guest if there is none, opens
 * a share link (`?share=`) by replacing it with `?score=`, and, with no score in the address, gives a library with
 * nothing in it a first score. `?local=1` skips all of it.
 */
export const bootstrap = Effect.gen(function* () {
  const query = new URLSearchParams(location.search);

  if (query.has("local")) {
    return;
  }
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

  if (scores._tag === "None" || scores.value.scores.length > 0) {
    return;
  }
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
