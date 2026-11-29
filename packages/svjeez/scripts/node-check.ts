import { BunRuntime } from "@effect/platform-bun";
import { Console, Effect, FileSystem, Path } from "effect";
import { emitSvg, isScene, validateSvg } from "svjeez/render";
import { ScriptError } from "../../../scripts/errors";
import { layer as services } from "../../../scripts/services";

// A dynamic module's factory result is validated as a scene or SVG below.
// oxlint-disable-next-line quality/no-unknown-returns
const isFactory = (value: unknown): value is () => unknown => typeof value === "function";

Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = path.join(import.meta.dirname, "..");

  const scenes = yield* fs.glob("skills/svjeez/examples/*.ts", { root });

  const [passed, failed] = yield* Effect.partition(
    scenes,
    Effect.fn(
      function* (scene) {
        const svg = yield* Effect.tryPromise({
          try: async (): Promise<string> => {
            const imported: unknown = await import(path.join(root, scene));
            if (typeof imported !== "object" || imported === null || !("default" in imported)) {
              throw new Error(`"${scene}" did not export a module.`);
            }
            const exported = imported.default;
            const made = isFactory(exported) ? exported() : exported;

            if (isScene(made)) {
              return emitSvg(made);
            }
            if (typeof made === "string") {
              return made;
            }
            throw new Error(`"${scene}" must export a scene, SVG string, or factory.`);
          },
          catch: (cause) => new ScriptError({ message: `Loading "${scene}" threw.`, cause }),
        });

        const { errors } = validateSvg(svg);

        if (errors.length > 0) {
          return yield* new ScriptError({ message: `The SVG is invalid: ${errors.join(" ")}` });
        }

        if (!svg.includes("@keyframes")) {
          return yield* new ScriptError({ message: "The scene has no animation." });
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
}).pipe(Effect.provide(services), BunRuntime.runMain);
