import { leadsheet } from "@svjeez/tab";
import { Effect, Option, Result, Schema } from "effect";
import { initial, view } from "tab-sync/client";
import type { Settled } from "tab-sync/client";
import { apply, diffOps, Doc, measuresOf, textOf } from "tab-sync/core";
import { ReplicaStore } from "tab-sync/replica";
import { LONG_SONG, TUNINGS, words } from "../doc/score.ts";
import { ScoreItem } from "./model.ts";
import type { Entry } from "./model.ts";
import { applyMutation } from "./queue.ts";
import { LibraryStore, LogEntry } from "./store.ts";
import { readVariations, VariationSets, writeVariations } from "./variations.ts";
import { Item } from "../practice/model.ts";
import { PracticeStore } from "../practice/store.ts";

/**
 * The page with no server: the library is the list in `LibraryStore`, and each score is its replica in
 * `ReplicaStore` (the replica machinery with no connection, see `connect`) with a log of its edits next to it.
 */

/** A new score's doc: one empty measure in standard tuning, as a room starts. */
export const BLANK: Doc = { measures: ["q r |"], tuning: ["E", "B", "G", "D", "A", "E"] };

/** The first score of a library: the default song. */
const SEED: Doc = { measures: measuresOf(LONG_SONG), tuning: words(TUNINGS[0]?.notes ?? "") };

const Scores = Schema.fromJsonString(Schema.Array(ScoreItem));

/** The library's scores, newest first; none where nothing is kept yet. */
export const readScores = Effect.gen(function* () {
  const json = yield* (yield* LibraryStore).read("scores");

  return json === undefined
    ? []
    : Option.getOrElse(Schema.decodeOption(Scores)(json), (): ReadonlyArray<ScoreItem> => []);
});

export const writeScores = (scores: ReadonlyArray<ScoreItem>) =>
  Effect.gen(function* () {
    yield* (yield* LibraryStore).write("scores", JSON.stringify(scores));
  });

/** Makes a score of `doc`: its replica first, so the library never lists one that is not there. Answers its id. */
export const makeScore = (title: string, doc: Doc) =>
  Effect.gen(function* () {
    const id = crypto.randomUUID().replaceAll("-", "").slice(0, 12);

    yield* (yield* ReplicaStore).save(id, {
      client: crypto.randomUUID(),
      state: { ...initial(), seq: 0, confirmed: doc },
    });
    yield* writeScores(applyMutation(yield* readScores, { _tag: "Create", id, title }, Date.now()));

    return id;
  });

/** Takes a score out of the library, with its replica and log. */
export const removeScore = (id: string) =>
  Effect.gen(function* () {
    yield* writeScores((yield* readScores).filter((score) => score.id !== id));
    yield* (yield* ReplicaStore).remove(id);
    yield* (yield* LibraryStore).forget(id);
    yield* writeVariations(id, []);
  });

/**
 * What runs before the page mounts: a library with no score gets the default song as "Untitled", and an address that
 * names no score of the library gets the one edited last.
 */
export const bootstrapLocal = Effect.gen(function* () {
  let scores = yield* readScores;

  if (scores.length === 0) {
    yield* makeScore("Untitled", SEED);
    scores = yield* readScores;
  }
  const wanted = new URLSearchParams(location.search).get("score");
  const latest = scores.reduce((a, b) => (b.updated > a.updated ? b : a));

  if (!scores.some((score) => score.id === wanted)) {
    history.replaceState(null, "", `?score=${latest.id}`);
  }
});

/** Keeps the edits a score's leader tab made final: in its log, and its place in the library moves up. */
export const record = (scoreId: string, settled: ReadonlyArray<Settled>) =>
  Effect.gen(function* () {
    const at = Date.now();

    yield* (yield* LibraryStore).append(
      scoreId,
      settled.map((each) => ({ ...each, at })),
    );
    yield* writeScores(
      (yield* readScores).map((score) =>
        score.id === scoreId ? { ...score, updated: at } : score,
      ),
    );
  });

/** A score's doc as this browser has it. */
export const docOf = (id: string) =>
  Effect.gen(function* () {
    const saved = yield* (yield* ReplicaStore).load(id);

    return Option.map(saved, ({ state }) => ({ doc: view(state), seq: state.seq }));
  });

/** The log as the history panel lists it: newest first, at most 200. */
export const entriesOf = (id: string) =>
  Effect.gen(function* () {
    const log = yield* (yield* LibraryStore).log(id);

    return log.slice(0, 200).map(({ seq, at, op }): Entry => ({
      seq,
      at,
      user: "",
      op:
        op._tag === "SetTuning"
          ? { _tag: "SetTuning", notes: op.notes }
          : {
              _tag: "ReplaceMeasures",
              from: op.from,
              removed: op.count,
              inserted: op.lines.length,
            },
    }));
  });

/** The doc as it was after edit `seq`: the current one with the edits after it taken back, newest first. */
export const docAt = (id: string, seq: number) =>
  Effect.gen(function* () {
    const now = yield* docOf(id);
    const log = yield* (yield* LibraryStore).log(id);

    if (Option.isNone(now)) {
      return Option.none<Doc>();
    }
    let doc = now.value.doc;

    for (const entry of log.filter((each) => each.seq > seq)) {
      for (const op of entry.undo) {
        const undone = apply(doc, op);

        doc = undone.ok ? undone.doc : doc;
      }
    }

    return Option.some(doc);
  });

/** The ops that turn the score into its version `seq`, and the doc they are made on: nothing if the log no longer reaches it. */
export const restoreOps = (id: string, seq: number) =>
  Effect.gen(function* () {
    const now = yield* docOf(id);
    const then = yield* docAt(id, seq);

    return Option.isSome(now) && Option.isSome(then)
      ? Option.some({ base: now.value.doc, ops: diffOps(now.value.doc, then.value) })
      : Option.none();
  });

/** A score as tab text, as the Worker exports it: comment lines with its title and tuning, then the measures. */
export const exportText = (id: string) =>
  Effect.gen(function* () {
    const now = yield* docOf(id);
    const title = (yield* readScores).find((score) => score.id === id)?.title || "score";

    return Option.map(now, ({ doc }) => ({
      title,
      text: `# ${title}\n# tuning: ${doc.tuning.join(" ")}\n${textOf(doc)}\n`,
    }));
  });

/** The whole library as one file: every score's doc and edit log. */
const Backup = Schema.Struct({
  format: Schema.Literal("tab-player-library"),
  version: Schema.Literal(1),
  exported: Schema.Finite,
  scores: Schema.Array(
    Schema.Struct({
      item: ScoreItem,
      doc: Doc,
      seq: Schema.Int,
      log: Schema.Array(LogEntry),
      variations: Schema.optionalKey(VariationSets),
    }),
  ),
  /** Each score's practice items, by score id. */
  practice: Schema.optionalKey(Schema.Record(Schema.String, Schema.Array(Item))),
});

export const exportBackup = Effect.gen(function* () {
  const store = yield* LibraryStore;
  const scores: Array<(typeof Backup.Type)["scores"][number]> = [];
  const everything = yield* (yield* PracticeStore).all;

  for (const item of yield* readScores) {
    const now = yield* docOf(item.id);

    if (Option.isSome(now)) {
      const variations = yield* readVariations(item.id);

      scores.push({
        item,
        doc: now.value.doc,
        seq: now.value.seq,
        log: yield* store.log(item.id),
        ...(variations.length > 0 && { variations }),
      });
    }
  }

  return JSON.stringify({
    format: "tab-player-library",
    version: 1,
    exported: Date.now(),
    scores,
    practice: Object.fromEntries(
      scores.flatMap(({ item }) => {
        const items = everything[item.id];

        return items === undefined || items.length === 0 ? [] : [[item.id, items]];
      }),
    ),
  } satisfies typeof Backup.Type);
});

/** What an import did: whether it worked, what to tell the user, and the score to open. */
export interface Imported {
  readonly ok: boolean;
  readonly message: string;
  readonly open: string | null;
}

/**
 * Takes a file into the library. A backup (JSON) adds its scores, or replaces those of the same id; tab text (what
 * "Download .txt" writes, or any tab, with its tuning in a `# tuning:` comment or standard) becomes a new score named
 * for the file.
 */
export const importFile = (name: string, text: string) =>
  Effect.gen(function* () {
    if (name.endsWith(".json") || text.trimStart().startsWith("{")) {
      const backup = Schema.decodeOption(Schema.fromJsonString(Backup))(text);

      if (Option.isNone(backup)) {
        return {
          ok: false,
          message: `${name} is not a library backup`,
          open: null,
        } satisfies Imported;
      }
      const store = yield* LibraryStore;
      const replicas = yield* ReplicaStore;

      for (const { item, doc, seq, log, variations } of backup.value.scores) {
        yield* replicas.save(item.id, {
          client: crypto.randomUUID(),
          state: { ...initial(), seq, confirmed: doc },
        });
        yield* store.forget(item.id);
        yield* store.append(item.id, log);
        if (variations !== undefined) {
          yield* writeVariations(item.id, variations);
        }
      }
      const added = new Set(backup.value.scores.map(({ item }) => item.id));

      for (const [id, items] of Object.entries(backup.value.practice ?? {})) {
        yield* (yield* PracticeStore).put(id, items);
      }

      yield* writeScores(
        [
          ...backup.value.scores.map(({ item }) => item),
          ...(yield* readScores).filter((score) => !added.has(score.id)),
        ].toSorted((a, b) => b.created - a.created),
      );

      return {
        ok: true,
        message: `Restored ${added.size} ${added.size === 1 ? "score" : "scores"}`,
        open:
          backup.value.scores.toSorted((a, b) => b.item.updated - a.item.updated)[0]?.item.id ??
          null,
      } satisfies Imported;
    }
    // The comment lines "Download .txt" puts first: not part of the score.
    const header = /^# [^\n]*\n# tuning: ([^\n]*)\n/.exec(text);
    const tuning = header?.[1] === undefined ? BLANK.tuning : words(header[1]);
    const measures = measuresOf(header === null ? text : text.slice(header[0].length));
    const read = apply(
      { measures: ["q r |"], tuning },
      {
        _tag: "ReplaceMeasures",
        from: 0,
        count: 1,
        lines: measures,
      },
    );

    if (measures.length === 0 || !read.ok) {
      return {
        ok: false,
        message: `${name} does not read as a tab${read.ok ? "" : `: ${read.reason}`}`,
        open: null,
      } satisfies Imported;
    }
    const title = name.replace(/\.[^.]*$/, "") || "Imported";

    return {
      ok: true,
      message: `Imported ${title}`,
      open: yield* makeScore(title, read.doc),
    } satisfies Imported;
  });

/** A new score of chord changes (see `leadsheet`): rests with chord markers, one bar to a measure. */
export const newFromChanges = (title: string, text: string) =>
  Effect.gen(function* () {
    const read = Result.try({ try: () => leadsheet(text), catch: (cause) => cause });

    if (Result.isFailure(read)) {
      return {
        ok: false,
        message: read.failure instanceof Error ? read.failure.message : "Not a lead sheet",
        open: null,
      } satisfies Imported;
    }
    const made = apply(BLANK, {
      _tag: "ReplaceMeasures",
      from: 0,
      count: 1,
      lines: read.success.measures,
    });

    return made.ok
      ? ({
          ok: true,
          message: `Created ${title}`,
          open: yield* makeScore(title, made.doc),
        } satisfies Imported)
      : ({ ok: false, message: made.reason, open: null } satisfies Imported);
  });

/** Saves a file through the browser, as a download. */
export const save = (name: string, type: string, content: string) =>
  Effect.try(() => {
    const link = document.createElement("a");

    link.href = URL.createObjectURL(new Blob([content], { type }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  });
