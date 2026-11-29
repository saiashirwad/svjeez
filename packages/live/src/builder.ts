import { Context, Effect, Layer } from "effect";

import { compile } from "./compile.ts";
import type { CompileOptions } from "./compile.ts";
import type { CompileError } from "./schema.ts";
import type { Program } from "./program.ts";
import { Runner } from "./runner.ts";
import type { Files } from "./schema.ts";

/**
 * Turns scene files into a program. A session asks it for every build and preview, so a host decides how a scene is
 * built: compiled and run by a `Runner` (`Builder.compiled`), or imported at its real paths. Builds may be asked for
 * concurrently; a builder whose builds share global state serialises them itself.
 */
export class Builder extends Context.Service<
  Builder,
  {
    readonly build: (files: Files, entry: string) => Effect.Effect<Program, CompileError>;
  }
>()("@svjeez/live/Builder") {
  /** Compiles the files and runs them in the `Runner` in the environment. */
  static compiled = (
    options: Omit<CompileOptions, "entry"> = {},
  ): Layer.Layer<Builder, never, Runner> =>
    Layer.effect(
      Builder,
      Effect.gen(function* () {
        const runner = yield* Runner;

        return Builder.of({
          build: (files, entry) =>
            compile(files, { ...options, entry }).pipe(Effect.provideService(Runner, runner)),
        });
      }),
    );
}
