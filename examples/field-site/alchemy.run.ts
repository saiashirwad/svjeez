import { providers, state, Website } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
import { Effect } from "effect";

export default Stack(
  "FieldsSite",
  {
    providers: providers(),
    state: state(),
  },
  Effect.gen(function* () {
    const site = yield* Website.StaticSite("Website", {
      command: "bunx --bun vite build",
      outdir: "dist",
      domain: "fields.texoport.in",
    });

    return { url: site.url };
  }),
);
