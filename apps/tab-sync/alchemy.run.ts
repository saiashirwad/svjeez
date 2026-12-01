// A separate stack from ../alchemy.run.ts so the existing deploy is untouched. `bun run dev` runs it locally.
import { providers, state } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
import { Effect } from "effect";
import SyncWorker from "./src/worker.ts";

export default Stack(
  "TabSync",
  {
    providers: providers(),
    state: state(),
  },
  Effect.gen(function* () {
    const worker = yield* SyncWorker;
    return { url: worker.url };
  }),
);
