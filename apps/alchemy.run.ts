// `bun run deploy:apps` builds both apps and ships each as a static site on its own subdomain of texoport.in.
import { providers, state, Website } from "@alchemy.run/cloudflare";
import { Stack } from "alchemy";
import { Effect } from "effect";

export default Stack(
  "SvjeezApps",
  {
    providers: providers(),
    state: state(),
  },
  Effect.gen(function* () {
    // Each app builds from the workspace's svjeez sources, which its own folder doesn't hold, so every deploy rebuilds.
    const embroidery = yield* Website.StaticSite("Embroidery", {
      command: "bun run build",
      cwd: "./embroidery",
      outdir: "dist",
      memo: false,
      domain: "embroidery.texoport.in",
    });
    const tabs = yield* Website.StaticSite("Tabs", {
      command: "bun run build",
      cwd: "./tab-player",
      outdir: "dist",
      memo: false,
      domain: "tabs.texoport.in",
    });

    return { embroidery: embroidery.url, tabs: tabs.url };
  }),
);
