import { BunRuntime } from "@effect/platform-bun";
import { runFilm } from "@svjeez/dom/vite";
import { Console, Effect, FileSystem, Function, Path, Predicate, Stream, String } from "effect";
import { Argument, Command } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { emitSvg, isScene, validateSvg } from "svjeez/render";
import { ScriptError } from "../../scripts/errors.ts";
import { layer as servicesLayer } from "../../scripts/services.ts";

// oxlint-disable-next-line quality/no-unknown-returns -- Private boundary guard; the factory result is validated immediately before use.
const isFactory = (value: unknown): value is () => unknown => typeof value === "function";

Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = path.join(import.meta.dirname, "..");

  const entries = [
    ...(yield* fs.glob("*/index.{ts,tsx}", { root })).map((file): [string, string] => [
      path.dirname(file),
      file,
    ]),
    ...(yield* fs.glob(
      "{{readme,mermaid-types}/*.{ts,tsx},dom-component/*.{bun,vite}.ts,dom-svelte/{app,*.bun,*.vite}.ts}",
      {
        root,
      },
    ))
      // show.ts is the helper every mermaid-types scene calls, not a scene.
      .filter((file) => file !== "mermaid-types/show.ts")
      .map((file): [string, string] => [file.replace(/\.tsx?$/, ""), file]),
  ];

  const files = new Map<string, string>();

  for (const [name, file] of entries) {
    const clash = files.get(name);

    if (clash !== undefined) {
      return yield* new ScriptError({
        message: `${clash} and ${file} both build dist/${name}.svg. Rename one.`,
      });
    }

    files.set(name, file);
  }

  const examples = [...files.keys()].sort();

  return yield* Command.make(
    "example",
    {
      names: Argument.ChoiceWithValue(
        "example",
        examples.map((name): [string, string] => [name, name]),
      ).pipe(Argument.variadic()),
    },
    Effect.fn(function* ({ names }) {
      const xmllint = yield* spawner
        .exitCode(ChildProcess.make({ stdout: "ignore", stderr: "ignore" })`xmllint --version`)
        .pipe(Effect.isSuccess);

      const [, failed] = yield* Effect.partition(
        names.length > 0 ? names : examples,
        Effect.fn(
          function* (name) {
            const file = path.join(root, files.get(name) ?? name);

            const svg = yield* Effect.tryPromise({
              try: async (): Promise<string> => {
                const module: unknown = file.endsWith(".vite.ts")
                  ? { default: (await runFilm(file)).svg }
                  : await import(file);
                if (!Predicate.hasProperty(module, "default")) {
                  throw new Error(`Expected a default export from ${file}`);
                }
                const exported = module.default;

                const made: unknown = isFactory(exported) ? exported() : exported;

                if (isScene(made)) {
                  return emitSvg(made);
                }
                if (typeof made !== "string") {
                  throw new Error(`Expected SVG from ${file}`);
                }
                return made;
              },
              catch: Function.identity,
            });

            const problem = xmllint
              ? yield* spawner
                  .string(
                    ChildProcess.make({
                      stdin: Stream.encodeText(Stream.make(svg)),
                    })`xmllint --noout -`,
                    { includeStderr: true },
                  )
                  .pipe(Effect.map(String.trim))
              : "";

            if (problem !== "") {
              return yield* Effect.fail(new Error(`xmllint: ${problem}`));
            }

            yield* fs.makeDirectory(path.join(root, "dist", path.dirname(name)), {
              recursive: true,
            });
            yield* fs.writeFileString(path.join(root, "dist", `${name}.svg`), svg);

            yield* Console.log(
              `✓ dist/${name}.svg  ${(svg.length / 1024).toFixed(1)} KB · ${svg.match(/@keyframes /g)?.length ?? 0} keyframes · ${svg.match(/animation-name:/g)?.length ?? 0} tracks`,
            );

            yield* Effect.forEach(validateSvg(svg).warnings, (warning) =>
              Console.warn(`  warning: ${warning}`),
            );
          },
          (effect, name) =>
            effect.pipe(
              Effect.mapError(
                (cause) => new ScriptError({ message: `Building "${name}" failed.`, cause }),
              ),
              Effect.tapCause(Effect.logError),
              Effect.mapError(() => name),
            ),
        ),
        { concurrency: "unbounded" },
      );

      if (!xmllint) {
        yield* Console.warn("xmllint not installed, skipped");
      }

      if (failed.length > 0) {
        return yield* new ScriptError({ message: `${failed.join(", ")} failed to build.` });
      }
    }),
  ).pipe(Command.run({ version: "internal" }));
}).pipe(Effect.provide(servicesLayer), BunRuntime.runMain);
