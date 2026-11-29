import vm from "node:vm";
import { Effect, Layer } from "effect";
import { asError, compileFailure, load } from "./commonjs.ts";
import type { Body, Define } from "./commonjs.ts";
import type { CompileError } from "./schema.ts";

import type { Namespace } from "./program.ts";
import { Runner } from "./runner.ts";
import type { Modules } from "./runner.ts";

const engine: Define = {
  name: "vm",
  define: (code, path) => {
    // SAFETY: the function is compiled with those two parameters.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- compileFunction cannot infer the signature from the supplied parameter names.
    return vm.compileFunction(code, ["require", "exports"], { filename: path }) as Body;
  },
};

const importLibraries = (
  modules: Modules,
  given: Readonly<Record<string, Namespace>>,
): Effect.Effect<Readonly<Record<string, Namespace>>, CompileError> =>
  Effect.forEach(
    modules.libraries,
    (name) =>
      Effect.map(
        given[name] !== undefined
          ? Effect.succeed(given[name])
          : Effect.tryPromise({
              try: (): Promise<Namespace> => import(name),
              catch: (thrown) => compileFailure(modules)(asError(thrown)),
            }),
        (namespace) => [name, namespace] as const,
      ),
    { concurrency: "unbounded" },
  ).pipe(Effect.map((entries): Readonly<Record<string, Namespace>> => Object.fromEntries(entries)));

/**
 * Runs scenes in this process, for tests and a CLI. The files run in this process's realm with its globals: the
 * compiler's checks are all that stands between a scene and the host, so use it for source you wrote or already trust.
 * A library resolves to the namespace in `libraries` when the host passes one, and through `import()` otherwise, so
 * whatever the process can import, a scene the allowlist let through can too.
 */
export const bunRunner = (
  libraries: Readonly<Record<string, Namespace>> = {},
): Layer.Layer<Runner> =>
  Layer.succeed(Runner, {
    run: (modules, { ids = true } = {}) =>
      importLibraries(modules, libraries).pipe(
        Effect.flatMap((namespaces) =>
          Effect.try({
            try: () => load(modules, namespaces, engine, ids),
            catch: (thrown) => compileFailure(modules)(asError(thrown)),
          }),
        ),
      ),
  });

export const BunRunner: Layer.Layer<Runner> = bunRunner();
