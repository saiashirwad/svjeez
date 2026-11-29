import { BunRuntime } from "@effect/platform-bun";
import { Console, Effect, FileSystem, Function, Path, Predicate } from "effect";
import { emitSvg, isScene, validateSvg } from "svjeez/render";
import { ScriptError } from "../../scripts/errors.ts";
import { layer as servicesLayer } from "../../scripts/services.ts";

// oxlint-disable-next-line quality/no-unknown-returns -- Private boundary guard; the factory result is validated immediately before use.
const isFactory = (value: unknown): value is () => unknown => typeof value === "function";

Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = path.join(import.meta.dirname, "..");

  const scenes = [
    ...(yield* Effect.filter(yield* fs.glob("*/index.{ts,tsx}", { root }), (scene) =>
      fs
        .exists(path.join(root, path.dirname(scene), "index.html"))
        .pipe(Effect.map((film) => !film)),
    )),
    // page-clock.ts and pipeline.ts were outside this check while it read only .tsx; keep them out.
    ...(yield* fs.glob("readme/*.{ts,tsx}", { root })).filter(
      (scene) => !["readme/page-clock.ts", "readme/pipeline.ts"].includes(scene),
    ),
  ];

  const [passed, failed] = yield* Effect.partition(
    scenes,
    Effect.fn(
      function* (scene) {
        const svg = yield* Effect.tryPromise({
          try: async (): Promise<string> => {
            const module: unknown = await import(path.join(root, scene));
            if (!Predicate.hasProperty(module, "default")) {
              throw new Error(`Expected a default export from ${scene}`);
            }
            const exported = module.default;
            const made: unknown = isFactory(exported) ? exported() : exported;

            if (isScene(made)) {
              return emitSvg(made);
            }
            if (typeof made !== "string") {
              throw new Error(`Expected SVG from ${scene}`);
            }
            return made;
          },
          catch: Function.identity,
        });

        const { errors } = validateSvg(svg);

        if (errors.length > 0) {
          return yield* new ScriptError({ message: `The SVG is invalid: ${errors.join(" ")}` });
        }

        yield* Console.log(`✓ ${scene}`);
      },
      (effect, scene) =>
        effect.pipe(
          Effect.mapError(
            (cause) => new ScriptError({ message: `Rendering "${scene}" failed.`, cause }),
          ),
          Effect.tapCause(Effect.logError),
          Effect.mapError(() => scene),
        ),
    ),
  );

  yield* Console.log(`${passed.length}/${scenes.length} scenes rendered on ${process.version}`);

  if (failed.length > 0) {
    return yield* new ScriptError({
      message: `Rendering ${failed.join(", ")} failed on ${process.version}.`,
    });
  }
}).pipe(Effect.provide(servicesLayer), BunRuntime.runMain);
