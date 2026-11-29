import { Builder, CompileError, programOf } from "@svjeez/live";
import type { Files, JsonObject, Namespace } from "@svjeez/live";
import { Effect, Layer, Option, Path, Semaphore } from "effect";
import { loadTypeGpu, trace } from "svjeez/render";

interface Transform {
  readonly filter: { readonly code?: ReadonlyArray<RegExp> };
  handler(source: string, file: string): { readonly code: string } | undefined;
}

/** The parts of `unplugin-typegpu` this loader calls, typed at the dynamic import's boundary. */
interface TypeGpuPlugin {
  readonly default: {
    raw(
      options: Record<string, never>,
      meta: { readonly framework: "bun" },
    ): {
      readonly transform: Transform;
    };
  };
}

const isPluginFactory = (value: unknown): value is TypeGpuPlugin["default"] =>
  typeof value === "object" && value !== null && "raw" in value && typeof value.raw === "function";

const isTypeGpuPlugin = (value: unknown): value is TypeGpuPlugin =>
  typeof value === "object" &&
  value !== null &&
  "default" in value &&
  isPluginFactory(value.default);

const isNamespace = (value: unknown): value is Namespace =>
  typeof value === "object" && value !== null;

/** What the loader hook reads while a build imports: the scene's files as edited, and the project's GPU transform. */
interface Loading {
  readonly files: Files;
  readonly transform?: Transform;
}

// Bun's plugins and module cache belong to the process, and it calls a loader hook outside any fiber. So the one hook
// reads this plain cell, set only while a build holds the permit, and every build in the process takes that permit.
let loading: Loading | undefined;
let hooked = false;
const permit = Semaphore.makeUnsafe(1);

/** Bun calls only the first matching loader, so one hook reads every file at its real path, edited text first. */
const hook = Effect.sync(() => {
  if (hooked) {
    return;
  }
  hooked = true;
  Bun.plugin({
    name: "svjeez-dev",
    setup: (build) => {
      build.onLoad(
        { filter: /^(?!.*\/node_modules\/).*\.[cm]?[jt]sx?$/ },
        async ({ path, loader }) => {
          const text = loading?.files[path] ?? (await Bun.file(path).text());
          const transform = loading?.transform;
          const contents =
            transform && (transform.filter.code?.some((pattern) => pattern.test(text)) ?? true)
              ? (transform.handler(text, path)?.code ?? text)
              : text;

          return { contents, loader };
        },
      );
    },
  });
});

/** The directory svjeez's own packages sit in, whose modules a rebuild must not import twice. */
const SVJEEZ = new URL("../..", import.meta.resolve("svjeez/render")).pathname;

/**
 * Drops from Bun's module cache what a build must read afresh: the scene's files, and every module under `root` but
 * node_modules and svjeez itself. A module that failed to evaluate is not listed in `require.cache`, but deleting its
 * key still drops it.
 */
const forget = (root: string, files: Files) => {
  for (const key of [...Object.keys(require.cache), ...Object.keys(files)]) {
    if (
      Object.hasOwn(files, key) ||
      (key.startsWith(root + "/") && !key.includes("/node_modules/") && !key.startsWith(SVJEEZ))
    ) {
      delete require.cache[key];
    }
  }
};

/** A stack frame's file, line and column. */
const FRAME = /(?:\(|at )(\/[^()]*?):(\d+):(\d+)\)?\s*$/;

/** A thrown value as a `CompileError` at the first frame in `dir`, or at the entry when none is. */
const located =
  (entry: string, dir: string) =>
  (thrown: unknown): CompileError => {
    const error = thrown instanceof Error ? thrown : new Error(String(thrown));
    const frame = (error.stack ?? "")
      .split("\n")
      .map((line) => FRAME.exec(line))
      .find((match) => match?.[1]?.startsWith(dir + "/") && !match[1].includes("/node_modules/"));

    return new CompileError({
      file: frame?.[1] ?? entry,
      line: Number(frame?.[2] ?? 1),
      col: Number(frame?.[3] ?? 1),
      message: error.message,
    });
  };

/** The project's TypeGPU transform, so a shader scene builds the same text the editor previews. */
const gpuTransform = Effect.fnUntraced(function* (
  entry: string,
  dir: string,
): Effect.fn.Return<Transform | undefined, CompileError> {
  const fail = located(entry, dir);
  const uses = yield* Effect.tryPromise({
    try: () => loadTypeGpu(dir, { transform: false }),
    catch: fail,
  });

  if (!uses) {
    return undefined;
  }
  const resolved = yield* Effect.option(Effect.try(() => Bun.resolveSync("unplugin-typegpu", dir)));

  if (Option.isNone(resolved)) {
    return undefined;
  }
  const module: unknown = yield* Effect.tryPromise({
    try: () => import(resolved.value),
    catch: fail,
  });

  if (!isTypeGpuPlugin(module)) {
    return yield* fail(new Error("unplugin-typegpu does not export a raw() plugin factory."));
  }

  return module.default.raw({}, { framework: "bun" }).transform;
});

/** Runs `effect` alone with tracing on, so every lane and span says where in `dir` it was written. */
const traced = <A, E>(dir: string, effect: Effect.Effect<A, E>): Effect.Effect<A, E> =>
  Effect.acquireUseRelease(
    Effect.sync(() => trace({ within: dir })),
    () => effect,
    (stop) => Effect.sync(stop),
  ).pipe(Effect.uninterruptible, permit.withPermits(1));

/**
 * A `Builder` that imports the scene at its real path with Bun, the edited files' text in memory. Every module under
 * `root` but node_modules and svjeez itself, and the scene's own files, is read afresh by each build. Builds take
 * one permit because Bun's loader and tracing are global, and run uninterruptibly because an `import` cannot be
 * stopped: cut short, it would go on reading the next build's text.
 */
export const BunImport = (root: string): Layer.Layer<Builder, never, Path.Path> =>
  Layer.effect(
    Builder,
    Effect.gen(function* () {
      const path = yield* Path.Path;

      yield* hook;

      return Builder.of({
        build: (files, entry) => {
          const dir = path.dirname(entry);

          return Effect.gen(function* () {
            const transform = yield* gpuTransform(entry, dir);
            const module = yield* Effect.acquireUseRelease(
              Effect.sync(() => {
                forget(root, files);
                loading = { files, ...(transform && { transform }) };
              }),
              () =>
                Effect.tryPromise({
                  try: async (): Promise<Namespace> => {
                    const module: unknown = await import(entry);

                    if (!isNamespace(module)) {
                      throw new Error(path.basename(entry) + " is not a module.");
                    }

                    return module;
                  },
                  catch: located(entry, dir),
                }),
              () =>
                Effect.sync(() => {
                  loading = undefined;
                  forget(root, files);
                }),
            );

            const program = programOf(module, {}, { ids: false, reset: () => {}, within: dir });

            return {
              ...program,
              render: (params?: JsonObject) => traced(dir, program.render(params)),
            };
          }).pipe((build) => traced(dir, build));
        },
      });
    }),
  );
