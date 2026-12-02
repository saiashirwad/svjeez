// A separate stack from ../alchemy.run.ts so the existing deploy is untouched. `bun run dev` runs it locally.
import { providers, state } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
import { Effect } from "effect";
import { Library } from "./src/library.ts";
import { Backups } from "./src/room.ts";
import SyncWorker from "./src/worker.ts";

export default Stack(
  "TabSync",
  {
    providers: providers(),
    state: state(),
  },
  Effect.gen(function* () {
    // The room binds this bucket for its backups; naming it here makes it part of the stack.
    const backups = yield* Backups;
    // The library's D1 database, with the migrations in ./migrations.
    const library = yield* Library;
    const worker = yield* SyncWorker;
    return { url: worker.url, backups: backups.bucketName, library: library.databaseName };
  }),
);
