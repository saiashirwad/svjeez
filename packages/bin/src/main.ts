import { BunFileSystem } from "@effect/platform-bun";
import { plugin } from "bun";
import { Effect } from "effect";
import { setHost } from "svjeez/render";
import { assets } from "./assets";
import { browserCommand, downloadChild, initCommand } from "./commands";
import { MODULES } from "./modules";
import { typeProblems } from "./types";

const built = process.env.SVJEEZ_VERSION;
const compiled = built !== undefined;
const version = built ?? "source";

/** The compiled binary carries each module; from source the virtual module would resolve back to itself, so load the file it stands for. */
const carry = (specifier: string, load: () => Promise<object>): Promise<object> =>
  compiled ? load() : import(import.meta.resolve(specifier));

if (!(await downloadChild(process.argv))) {
  plugin({
    name: "svjeez-carried",
    setup(build) {
      for (const [specifier, load] of MODULES) {
        build.module(specifier, async () => ({
          exports: { ...(await carry(specifier, load)) },
          loader: "object",
        }));
      }
    },
  });

  setHost({
    version: `${version} (single-file binary, bun ${Bun.version})`,
    self: compiled ? [process.execPath] : [process.execPath, ...process.execArgv, Bun.main],
    skill: async () => {
      const { skill, skillBinary } = await assets();

      return new Map<string, string | Uint8Array>([
        ...Object.entries(skill),
        ...Object.entries(skillBinary).map(
          ([path, data]) => [path, Buffer.from(data, "base64")] as const,
        ),
      ]);
    },
    module: (name) => {
      const load = MODULES.get(name);

      return load && carry(name, load);
    },
    // FileSystem is all it needs; BunServices.layer is undefined at startup in the compiled bundle.
    check: (file) =>
      Effect.runPromise(typeProblems(file).pipe(Effect.provide(BunFileSystem.layer))),
    commands: [initCommand, browserCommand],
    installBrowser: "svjeez browser install",
  });

  await import("../../svjeez/src/cli.ts");
}
