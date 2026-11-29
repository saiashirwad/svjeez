import type { Controls, Files, Signals } from "@svjeez/live";
import { Data, Duration, Effect, Option, Semaphore } from "effect";
import type { Path } from "effect";
import { defaults } from "svjeez/params";
import type { Schema } from "svjeez/params";
import { emitBuild, isScene, loadTypeGpu, trace } from "svjeez/render";
import type { Scene, SvgBuild } from "svjeez/render";

/** The scene did not build: it threw, or its default export is not a scene. The message says where, when it can. */
export class BuildFailed extends Data.TaggedError("BuildFailed")<{
  readonly message: string;
}> {}

/** Whether a value is a `BuildFailed`, without `instanceof`: it is a tagged error, so its `_tag` says. */
export const isBuildFailed = (value: unknown): value is BuildFailed =>
  typeof value === "object" && value !== null && "_tag" in value && value._tag === "BuildFailed";

/** What a scene module may export. Each value is checked before it is used. */
interface SceneModule {
  readonly default?: unknown;
  readonly params?: unknown;
  readonly controls?: unknown;
}

const isSceneModule = (value: unknown): value is SceneModule =>
  typeof value === "object" && value !== null;

/** `export const controls = (d) => ({ ...d, rhythm: derive(…) })`: the scene's own controls, made from its signals. */
export type ControlsOf = (signals: Signals) => Controls;

export interface Built extends SvgBuild {
  /** How long the import and the emit took, in milliseconds. */
  readonly ms: number;
  readonly controls?: ControlsOf;
}

/** A scene module's default export, when it is a function: called with the params' values, if it takes them. */
type Make = (values?: unknown) => Scene | string | Promise<Scene | string>;

const isMake = (value: unknown): value is Make => typeof value === "function";

const isControlsOf = (value: unknown): value is ControlsOf => typeof value === "function";

const isParam = (value: unknown): value is { readonly kind: string } =>
  typeof value === "object" && value !== null && "kind" in value;

const isSchema = (value: unknown): value is Schema =>
  typeof value === "object" && value !== null && Object.values(value).every(isParam);

/** The module cache Bun shares between `import` and `require`. Deleting a key makes the next import read the file again. */
export const forget = (drop: (path: string) => boolean): void => {
  for (const key of Object.keys(require.cache)) {
    if (drop(key)) {
      delete require.cache[key];
    }
  }
};

interface Transform {
  readonly filter: { readonly code?: ReadonlyArray<RegExp> };
  handler(source: string, file: string): { readonly code: string } | undefined;
}

/** The parts of `unplugin-typegpu` this server calls, typed at the dynamic import's boundary. */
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

// Bun calls only the first matching loader. A single hook reads the entry and dependencies at their
// real paths, then compiles GPU functions when the scene's own transform selects the source.
let overlay: Files = {};
let transform: Transform | undefined;
let plugged = false;
const permit = Semaphore.makeUnsafe(1);
/** Installs the loader hook once. Bun calls it outside any fiber, so it reads the plain variables above. */
const plug = Effect.sync(() => {
  if (plugged) {
    return;
  }
  plugged = true;
  Bun.plugin({
    name: "svjeez-dev-overlay",
    setup: (build) => {
      build.onLoad(
        { filter: /^(?!.*\/node_modules\/).*\.[cm]?[jt]sx?$/ },
        async ({ path, loader }) => {
          const text = overlay[path] ?? (await Bun.file(path).text());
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

const describeError = (thrown: unknown, dir: string): string => {
  const error = thrown instanceof Error ? thrown : new Error(String(thrown));

  const here = (error.stack ?? "")
    .split("\n")
    .find((line) => line.includes(dir + "/") && !line.includes("/node_modules/"));

  const where = here?.trim().replace(/^at\s+/, "");
  return error.message + (where && !error.message.includes(where) ? "\n    at " + where : "");
};

/** A thrown value as a `BuildFailed`, naming the line under `dir` it came from. */
const failed =
  (dir: string) =>
  (thrown: unknown): BuildFailed =>
    new BuildFailed({ message: describeError(thrown, dir) });

/** Use the project's TypeGPU transform on the same text that the editor is previewing. */
const gpuTransform = Effect.fnUntraced(function* (
  dir: string,
): Effect.fn.Return<Transform | undefined, BuildFailed> {
  const uses = yield* Effect.tryPromise({
    try: () => loadTypeGpu(dir, { transform: false }),
    catch: failed(dir),
  });

  if (!uses) {
    return undefined;
  }
  const entry = yield* Effect.option(Effect.try(() => Bun.resolveSync("unplugin-typegpu", dir)));

  if (Option.isNone(entry)) {
    return undefined;
  }
  const module: unknown = yield* Effect.tryPromise({
    try: () => import(entry.value),
    catch: failed(dir),
  });

  if (!isTypeGpuPlugin(module)) {
    return yield* new BuildFailed({
      message: "unplugin-typegpu does not export a raw() plugin factory.",
    });
  }
  return module.default.raw({}, { framework: "bun" }).transform;
});

/** What a scene module made, and its own controls when it has them. */
interface Loaded {
  readonly value: Scene | string;
  readonly controls?: ControlsOf;
}

/** Imports a scene module and makes its scene, with its params' defaults when it takes them. */
const loadScene = Effect.fnUntraced(function* (
  path: Path.Path,
  file: string,
): Effect.fn.Return<Loaded, BuildFailed> {
  const dir = path.dirname(file);
  const module: unknown = yield* Effect.tryPromise({ try: () => import(file), catch: failed(dir) });

  if (!isSceneModule(module)) {
    return yield* new BuildFailed({ message: path.basename(file) + " did not export a module." });
  }
  const made = module.default;
  const values = isSchema(module.params) ? defaults(module.params) : undefined;
  const value = isMake(made)
    ? yield* Effect.tryPromise({ try: async () => made(values), catch: failed(dir) })
    : made;

  if (!isScene(value) && typeof value !== "string") {
    return yield* new BuildFailed({
      message:
        path.basename(file) +
        " must export default a scene, as in `export default scene({ ... }, () => ...)`, an SVG string, or a function that returns either.",
    });
  }
  return { value, ...(isControlsOf(module.controls) && { controls: module.controls }) };
});

/**
 * Import a scene with the proposed edits in memory. Dependencies are invalidated before and after a dependency
 * preview so no following build sees unsaved text. Builds share one permit because Bun's loader and tracing are global,
 * and run uninterruptibly because an `import` cannot be stopped: cut short, it would read the next build's edits.
 */
export const buildScene = (
  path: Path.Path,
  file: string,
  text?: string,
  others: Files = {},
  drop?: (path: string) => boolean,
): Effect.Effect<Built, BuildFailed> => {
  const dir = path.dirname(file);
  const invalidate = Object.keys(others).length > 0 ? drop : undefined;
  const clear = Effect.sync(() => {
    delete require.cache[file];
    if (invalidate) {
      forget(invalidate);
    }
  });
  const reset = Effect.sync(() => {
    overlay = {};
    transform = undefined;
  });

  return Effect.gen(function* () {
    yield* Effect.acquireRelease(Effect.andThen(plug, clear), () => Effect.andThen(reset, clear));
    const gpu = yield* gpuTransform(dir);

    yield* Effect.sync(() => {
      transform = gpu;
      overlay = text === undefined ? others : { ...others, [file]: text };
    });
    yield* Effect.acquireRelease(
      Effect.sync(() => trace({ within: dir })),
      (stop) => Effect.sync(stop),
    );
    const { value, controls } = yield* loadScene(path, file);
    const built = yield* Effect.try({
      try: () => emitBuild(value, { within: dir }),
      catch: failed(dir),
    });

    return { ...built, ...(controls && { controls }) };
  }).pipe(
    Effect.scoped,
    Effect.timed,
    Effect.map(([took, built]) => ({ ...built, ms: Duration.toMillis(took) })),
    Effect.uninterruptible,
    permit.withPermits(1),
  );
};
