import { providers, state, Website } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
import { Effect } from "effect";

export default Stack(
  "SvjeezSite",
  {
    providers: providers(),
    state: state(),
  },
  Effect.gen(function* () {
    const site = yield* Website.Astro("Website", {
      astro: { output: "static" },
      prerenderEnvironment: "node",
      assets: { notFoundHandling: "404-page" },
      domain: "svjeez.texoport.in",
    });

    return { url: site.url };
  }),
);
