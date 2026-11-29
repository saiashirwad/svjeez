import { dirname } from "node:path";
import { Config, Effect, Option } from "effect";
import { Command, Flag } from "effect/cli";
import { hostOf } from "../host";
import { PARAM_FLAGS, optional, out, paramArgs, sceneFile } from "./flags";
import { Entry, attempt, usage } from "./runtime";

export const dev = Command.make(
  "dev",
  {
    file: sceneFile,
    port: optional(
      Flag.Int("port").pipe(Flag.withDescription("the port to serve on (default 5173, or $PORT)")),
    ),
    out: out("also write the SVG here on every rebuild"),
    ...PARAM_FLAGS,
  },
  Effect.fn("dev")(function* (values) {
    const entry = yield* Entry;
    const fromEnv = yield* Config.option(Config.Port("PORT")).pipe(
      Effect.mapError(() => usage("$PORT needs a whole number from 0 to 65535.")),
    );
    const port = values.port ?? Option.getOrUndefined(fromEnv);

    if (port !== undefined && !(port >= 0 && port < 65_536)) {
      return yield* usage(`--port needs a whole number from 0 to 65535, got ${port}.`);
    }

    const { dev: serve } = yield* attempt(() => import("../dev"));

    return yield* Effect.scoped(
      serve({
        file: values.file,
        command: hostOf().self ?? [process.execPath, ...process.execArgv, entry.file],
        args: paramArgs(values),
        files: values.params === undefined ? [] : [values.params],
        // From a source checkout, a change to the CLI itself rebuilds the preview too.
        dirs: entry.file.endsWith(".ts") ? [dirname(entry.file)] : [],
        port,
        out: values.out,
      }).pipe(Effect.andThen(Effect.never)),
    );
  }),
).pipe(
  Command.withDescription(
    "Serve a preview with a scrubber and a timeline, and rebuild it when a file beside the scene changes.",
  ),
);
