import { Command } from "@effect/ui";
import { Effect, Layer, Option, Schema } from "effect";
import { ReplicaStore } from "tab-sync/replica";
import { Sync } from "../sync/sync.ts";
import {
  docAt,
  entriesOf,
  exportBackup,
  exportText,
  importFile,
  newFromChanges,
  restoreOps,
  save,
} from "./local.ts";
import { ProductMessage } from "./model.ts";
import { LibraryStore } from "./store.ts";
import { PracticeStore } from "../practice/store.ts";

const File = Schema.Struct({ name: Schema.String, text: Schema.String });

/**
 * What the page asks the Worker about a score's history, answered from this device's log, in the messages the Worker's
 * answers make: `history` the entries, `version` the doc after edit `seq`, `restore` an edit that turns the score into it.
 */
export class LocalScore extends Command.Service<LocalScore>()("product/LocalScore", {
  args: {
    what: Schema.Literals(["history", "version", "restore"]),
    id: Schema.String,
    seq: Schema.optionalKey(Schema.Finite),
  },
  success: ProductMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const sync = yield* Sync;
      const store = yield* LibraryStore;
      const replicas = yield* ReplicaStore;

      return ({ what, id, seq }) =>
        Effect.gen(function* () {
          const gone = ProductMessage.Replied({
            tag: what,
            key: "",
            status: 404,
            data: { error: "That version is no longer kept" },
          });

          if (what === "history") {
            return ProductMessage.Replied({
              tag: "history",
              key: "",
              status: 200,
              data: { entries: yield* entriesOf(id) },
            });
          }
          if (seq === undefined) {
            return gone;
          }
          if (what === "version") {
            const doc = yield* docAt(id, seq);

            return Option.isSome(doc)
              ? ProductMessage.Replied({
                  tag: "version",
                  key: "",
                  status: 200,
                  data: { seq, doc: doc.value },
                })
              : gone;
          }
          const restore = yield* restoreOps(id, seq);

          if (Option.isNone(restore)) {
            return gone;
          }
          yield* sync.submit(restore.value.base, restore.value.ops, null);

          return ProductMessage.Replied({
            tag: "restored",
            key: String(seq),
            status: 200,
            data: null,
          });
        }).pipe(
          Effect.provideService(LibraryStore, store),
          Effect.provideService(ReplicaStore, replicas),
        );
    }),
  );
}

/** Files, on this device: `changes` makes a score from a lead sheet (the file's name is the title), `download` a score as .txt, `backup` the whole library as JSON, `import` files into it. */
export class LocalFiles extends Command.Service<LocalFiles>()("product/LocalFiles", {
  args: {
    what: Schema.Literals(["download", "backup", "import", "changes"]),
    id: Schema.optionalKey(Schema.String),
    files: Schema.optionalKey(Schema.Array(File)),
  },
  success: ProductMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* LibraryStore;
      const replicas = yield* ReplicaStore;
      const practice = yield* PracticeStore;

      return ({ what, id, files }) =>
        Effect.gen(function* () {
          if (what === "import") {
            let last = { ok: true, message: "", open: null as string | null };

            for (const { name, text } of files ?? []) {
              const done = yield* importFile(name, text);

              last = { ...done, open: done.open ?? last.open };
              if (!done.ok) {
                break;
              }
            }

            return ProductMessage.ImportDone(last);
          }
          if (what === "changes") {
            return ProductMessage.ImportDone(
              yield* newFromChanges(files?.[0]?.name ?? "Changes", files?.[0]?.text ?? ""),
            );
          }
          if (what === "backup") {
            yield* save(
              `tab-player-backup-${new Date().toISOString().slice(0, 10)}.json`,
              "application/json",
              yield* exportBackup,
            );

            return ProductMessage.DownloadDone({ ok: true });
          }
          const exported = yield* exportText(id ?? "");

          if (Option.isNone(exported)) {
            return ProductMessage.DownloadDone({ ok: false });
          }
          yield* save(`${exported.value.title}.txt`, "text/plain", exported.value.text);

          return ProductMessage.DownloadDone({ ok: true });
        }).pipe(
          Effect.provideService(LibraryStore, store),
          Effect.provideService(ReplicaStore, replicas),
          Effect.provideService(PracticeStore, practice),
          Effect.orElseSucceed(() => ProductMessage.DownloadDone({ ok: false })),
        );
    }),
  );
}

/** The commands over this device's history and files: provide with the stores and the page's `Sync`. */
export const LocalLive = Layer.merge(LocalScore.layer, LocalFiles.layer);
