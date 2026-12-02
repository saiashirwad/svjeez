import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Config, Data, Effect, FileSystem, Option, Schema, Stdio } from "effect";
import type { CliError } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { isStandardJsonSchema } from "../author/standard";
import type { StandardSchemaV1 } from "../author/standard";
import type { FrameTimes } from "../frames";
import { hostOf } from "../host";
import { resolveInstalled } from "../installed";
import { loadTypeGpu } from "../load-typegpu";
import { isObject, isString } from "../model/guards";
import { settledAt } from "../model/time";
import { isRecord, parse } from "../params";
import type { Json, Param, Schema as ParamSchema, Values } from "../params";
import { emitSvg, isScene } from "../render";
import type { LaneReport, Scene } from "../render";
import type { ParamFlags } from "./flags";
import { Entry, Exited, attempt, traced, usage } from "./runtime";

type Value = string | Scene;

type ParamsSchema = ParamSchema | StandardSchemaV1;

type LoadedParams = Json | Values<ParamSchema>;

type Build = (values?: LoadedParams) => Value | Promise<Value>;

/** The module's default export gave no scene: check reports it as a compile error, the other commands as a usage error. */
export class NotAScene extends Data.TaggedError("NotAScene")<{ readonly message: string }> {}

/** An import that failed, kept apart from a scene that throws so the loader can try tsx or Bun first. */
class ImportFailed extends Data.TaggedError("ImportFailed")<{ readonly error: unknown }> {}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const failedWith =
  (code: string) =>
  (failed: ImportFailed): boolean =>
    isObject(failed.error) && "code" in failed.error && failed.error.code === code;

interface TsxApi {
  register(): void;
}

const isTsxApi = (value: unknown): value is TsxApi =>
  isObject(value) && "register" in value && typeof value.register === "function";

const isBuild = (value: unknown): value is Build => typeof value === "function";

const isParam = (p: unknown): p is Param => typeof p === "object" && p !== null && "kind" in p;

const isParamSchema = (value: unknown): value is ParamSchema =>
  isObject(value) && Object.values(value).every(isParam);

/** A Standard Schema may be callable (ArkType's are), so a function can carry `~standard` too. */
const isRawStandardSchema = (value: unknown): value is StandardSchemaV1 => {
  if (!(isObject(value) || typeof value === "function") || !("~standard" in value)) {
    return false;
  }
  const std = value["~standard"];

  return (
    isObject(std) &&
    "version" in std &&
    std.version === 1 &&
    "validate" in std &&
    typeof std.validate === "function"
  );
};

const isParamsSchema = (value: unknown): value is ParamsSchema =>
  isParamSchema(value) || isRawStandardSchema(value);

const isStandardSchema = (schema: ParamsSchema): schema is StandardSchemaV1 =>
  "~standard" in schema;

const jsonSchemaPropertyTypes = (schema: StandardSchemaV1): Map<string, string> | undefined => {
  if (!isStandardJsonSchema(schema)) {
    return undefined;
  }

  try {
    const doc: unknown = schema["~standard"].jsonSchema.input({ target: "draft-2020-12" });

    if (isObject(doc) && "properties" in doc && isObject(doc.properties)) {
      const types = new Map<string, string>();

      for (const [key, prop] of Object.entries(doc.properties)) {
        if (isObject(prop) && "type" in prop && isString(prop.type)) {
          types.set(key, prop.type);
        }
      }

      return types;
    }
  } catch {
    return undefined;
  }

  return undefined;
};

const formatIssuePath = (path: StandardSchemaV1.Issue["path"]): string => {
  if (!path || path.length === 0) {
    return "";
  }

  return `${path
    .map((part) => (isObject(part) && "key" in part ? String(part.key) : String(part)))
    .join(".")}: `;
};

const listParam = (key: string) =>
  usage(`--param ${key} is a list. Put lists in a JSON file and pass it with --params.`);

const paramValue = Effect.fn("paramValue")(function* (
  key: string,
  raw: string,
  schema: ParamsSchema,
  propertyTypes: ReadonlyMap<string, string> | undefined,
) {
  const asNumber = raw.trim() === "" ? Number.NaN : Number(raw);

  if (!isStandardSchema(schema)) {
    const declared = Object.hasOwn(schema, key) ? schema[key] : undefined;

    if (declared?.kind === "list") {
      return yield* listParam(key);
    }

    return declared?.kind === "number" && Number.isFinite(asNumber) ? asNumber : raw;
  }

  const kind = propertyTypes?.get(key);

  if (kind === "array") {
    return yield* listParam(key);
  }

  if ((kind === "number" || kind === "integer") && Number.isFinite(asNumber)) {
    return asNumber;
  }

  return kind === "boolean" && (raw === "true" || raw === "false") ? raw === "true" : raw;
});

const decodeJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Json));

const valuesFor = Effect.fn("valuesFor")(function* (
  file: string,
  schema: ParamsSchema,
  flags: ParamFlags,
) {
  const fs = yield* FileSystem.FileSystem;

  const text =
    flags.params === undefined
      ? "{}"
      : yield* fs
          .readFileString(flags.params)
          .pipe(
            Effect.mapError(() =>
              usage(
                `--params ${flags.params}: no such file. Pass a JSON file of values for ${file}'s params.`,
              ),
            ),
          );

  const json: Json = yield* decodeJson(text).pipe(
    Effect.mapError((issue) => usage(`--params ${flags.params} is not JSON: ${issue.message}`)),
  );

  const given = isRecord(json)
    ? json
    : yield* usage(`--params ${flags.params} needs a JSON object keyed by param name.`);

  const propertyTypes = isStandardSchema(schema) ? jsonSchemaPropertyTypes(schema) : undefined;

  const pairs = yield* Effect.forEach(flags.param ?? [], (pair) => {
    const equals = pair.indexOf("=");
    const key = pair.slice(0, equals);

    return equals < 1
      ? Effect.fail(usage(`--param needs key=value, got "${pair}".`))
      : paramValue(key, pair.slice(equals + 1), schema, propertyTypes).pipe(
          Effect.map((value) => [key, value] as const),
        );
  });

  const merged = { ...given, ...Object.fromEntries(pairs) };

  if (!isStandardSchema(schema)) {
    return yield* Effect.try({
      try: (): LoadedParams => parse(schema, merged),
      catch: (error) => usage(`${file}: ${messageOf(error)}`),
    });
  }

  const result = yield* Effect.promise(async () => schema["~standard"].validate(merged));

  if (result.issues) {
    return yield* usage(
      `${file}: ${result.issues.map((issue) => `${formatIssuePath(issue.path)}${issue.message}`).join("; ")}`,
    );
  }

  // SAFETY: schema["~standard"].validate() validated the input into the module's own params output type.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return result.value as LoadedParams;
});

/** The scene's folder, with symlinks resolved, where its authored source lives. */
export const sceneDir = Effect.fn("sceneDir")(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const dir = dirname(resolve(file));

  return yield* fs.realPath(dir).pipe(Effect.orElseSucceed(() => dir));
});

const importModule = (url: string) =>
  Effect.tryPromise({
    try: async (): Promise<object> => {
      const module: unknown = await import(/* @vite-ignore */ url);

      if (!isObject(module)) {
        throw new Error(`${url} did not export a module.`);
      }

      return module;
    },
    catch: (error) => new ImportFailed({ error }),
  });

const TsxManifest = Schema.fromJsonString(
  Schema.Struct({
    exports: Schema.Struct({
      "./esm/api": Schema.Struct({
        import: Schema.Union([Schema.String, Schema.Struct({ default: Schema.String })]),
      }),
    }),
  }),
);

/** tsx's ESM API, as this CLI resolves it, or else from the tsx installed in the working directory. */
const tsxApi = importModule("tsx/esm/api").pipe(
  Effect.catchIf(failedWith("ERR_MODULE_NOT_FOUND"), (failed) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const manifest = resolveInstalled("tsx/package.json", join(process.cwd(), "package.json"));

      if (manifest === undefined) {
        return yield* failed;
      }

      const { exports } = yield* fs.readFileString(manifest).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(TsxManifest)),
        Effect.mapError((error) => new ImportFailed({ error })),
      );
      const target = exports["./esm/api"].import;

      return yield* importModule(
        new URL(isString(target) ? target : target.default, pathToFileURL(manifest)).href,
      );
    }),
  ),
);

const cannotLoad = (file: string) =>
  usage(
    `Node cannot load ${file}. Install tsx, run \`bunx --bun svjeez\`, or compile it to .js first.`,
  );

/** Runs the same command again under Bun, which loads .ts itself, and ends with its exit code. */
const underBun = Effect.fn("underBun")(function* (file: string) {
  const again = yield* Config.option(Config.String("SVJEEZ_REEXEC"));

  if (Option.isSome(again)) {
    return yield* cannotLoad(file);
  }

  const entry = yield* Entry;
  const args = yield* Stdio.Stdio.use(({ args }) => args);
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const code = yield* spawner
    .exitCode(
      ChildProcess.make({
        stdin: "inherit",
        stdout: "inherit",
        stderr: "inherit",
        env: { SVJEEZ_REEXEC: "1" },
        extendEnv: true,
      })`bun ${entry.file} ${args}`,
    )
    .pipe(Effect.mapError(() => cannotLoad(file)));

  return yield* new Exited({ code: Number(code) });
});

/** Loads a .ts scene where Node can't: through tsx when it is installed, else by running again under Bun. */
const viaTsx = Effect.fn("viaTsx")(function* (file: string, url: string) {
  const api = yield* tsxApi.pipe(Effect.catchTag("ImportFailed", () => underBun(file)));

  if (!isTsxApi(api)) {
    return yield* usage("tsx/esm/api has no register().");
  }

  yield* Effect.sync(() => api.register());

  return yield* importModule(new URL("?svjeez-tsx", url).href);
});

/** What a scene file makes: an SVG string, or a scene built with its params. */
export const loadValue = Effect.fn("loadValue")(function* (file: string, flags: ParamFlags = {}) {
  const fs = yield* FileSystem.FileSystem;
  const path = resolve(file);
  const given = flags.params !== undefined || (flags.param?.length ?? 0) > 0;

  if (!(yield* fs.exists(path))) {
    return yield* usage(`${file}: no such file.`);
  }

  if (path.endsWith(".svg")) {
    return given
      ? yield* usage(
          `${file} is an SVG, so it has no params to fill. Pass the scene module instead.`,
        )
      : yield* fs.readFileString(path);
  }

  const url = pathToFileURL(path).href;

  yield* attempt(() => loadTypeGpu(dirname(path)));

  const module = yield* importModule(url).pipe(
    Effect.catchIf(failedWith("ERR_UNKNOWN_FILE_EXTENSION"), () => viaTsx(file, url)),
    Effect.catchTag("ImportFailed", (failed) => Effect.die(failed.error)),
  );

  const schema = "params" in module && isParamsSchema(module.params) ? module.params : undefined;

  if (given && !schema) {
    return yield* usage(
      `${file} has no \`export const params\` schema, so --params and --param have nothing to fill. Declare one with param from svjeez/params or a Standard Schema, or drop the flags.`,
    );
  }

  const values = schema ? yield* valuesFor(file, schema, flags) : undefined;
  const exported = "default" in module ? module.default : undefined;
  const value: unknown = isBuild(exported)
    ? yield* Effect.promise(async () => (values === undefined ? exported() : exported(values)))
    : exported;

  return isScene(value) || isString(value)
    ? value
    : yield* new NotAScene({
        message: `${file} must export default a scene, as in \`export default scene({ ... }, () => ...)\`, an SVG string, or a function that returns either.`,
      });
});

export interface Built {
  readonly svg: string;
  readonly scene?: Scene;
  /** What emitting the SVG warned about. */
  readonly warnings: ReadonlyArray<string>;
  readonly lanes: ReadonlyArray<LaneReport>;
}

/** Loads a scene file and emits its SVG. With `sources`, lanes and warnings say where in the scene they were authored. */
export const build = Effect.fn("build")(function* (
  file: string,
  flags: ParamFlags,
  sources = false,
) {
  const within = sources && !file.endsWith(".svg") ? yield* sceneDir(file) : undefined;
  const warnings: Array<string> = [];
  const lanes: Array<LaneReport> = [];

  const emitted = yield* loadValue(file, flags).pipe(
    Effect.catchTag("NotAScene", ({ message }) => Effect.fail(usage(message))),
    Effect.map((value) =>
      isScene(value)
        ? {
            scene: value,
            svg: emitSvg(value, {
              onWarning: (warning) => warnings.push(warning.message),
              onLane: (lane) => lanes.push(lane),
              sources: within !== undefined,
            }),
          }
        : { svg: value },
    ),
    traced({ within }),
  );

  return { ...emitted, warnings, lanes } satisfies Built;
});

/** An optional package such as @svjeez/video: the one the host carries, else the one installed here. */
export const loadOptional = Effect.fn("loadOptional")(function* (name: string, command: string) {
  const carried = hostOf().module?.(name);

  if (carried) {
    return yield* attempt(() => carried);
  }

  const entry = yield* Entry;
  const path =
    resolveInstalled(name, join(process.cwd(), "package.json")) ??
    resolveInstalled(name, entry.file) ??
    (yield* usage(`svjeez ${command} needs ${name}. Install it with \`npm i -D ${name}\`.`));

  return yield* importModule(pathToFileURL(path).href).pipe(
    Effect.catchTag("ImportFailed", (failed) => Effect.die(failed.error)),
  );
});

type Stages = Readonly<Record<string, number>>;

/** The moment each stage of a scene's timeline is settled, by name: what `--times` and `--at` take in place of seconds. */
export const stageTimes = (scene: Scene | undefined): Stages =>
  Object.fromEntries((scene?.stages ?? []).map((stage) => [stage.name, settledAt(stage)]));

/** A time written as the name of one of the scene's stages; undefined for a number or nothing. */
const stageTime = (
  flag: string,
  text: string,
  stages: Stages,
): Effect.Effect<number | undefined, CliError.UserError> => {
  const name = text.trim();

  if (Object.hasOwn(stages, name)) {
    return Effect.succeed(stages[name]);
  }

  if (name === "" || !Number.isNaN(Number(name))) {
    return Effect.undefined;
  }

  const known = Object.keys(stages);

  return Effect.fail(
    usage(
      `--${flag} has "${name}", which is neither a number nor a stage of the scene. ${
        known.length === 0
          ? "The scene has no stages; name them with timeline({ ... }) and scene({ timeline })."
          : `Known stages: ${known.join(", ")}.`
      }`,
    ),
  );
};

/** The frames to render: --times, or --count of them across the scene (6 without either). */
export const frameTimes = Effect.fn("frameTimes")(function* (
  times: string | undefined,
  count: number | undefined,
  stages: Stages = {},
) {
  if (times !== undefined && count !== undefined) {
    return yield* usage("Pass --times or --count, not both.");
  }

  if (times !== undefined) {
    const parsed = yield* Effect.forEach(times.split(","), (time) =>
      time.trim() === ""
        ? Effect.fail(usage(`--times has an empty entry: "${times}".`))
        : stageTime("times", time, stages).pipe(
            Effect.map((stage) => stage ?? Number(time.trim())),
          ),
    );

    return { times: parsed } satisfies FrameTimes;
  }

  const frames = count ?? 6;

  return Number.isInteger(frames) && frames > 0
    ? ({ count: frames } satisfies FrameTimes)
    : yield* usage(`--count needs a positive whole number, got ${frames}.`);
});

/** Times for check: seconds from 0 or stage names, separated by commas. */
export const checkTimes = (flag: string, text: string, stages: Stages = {}) =>
  Effect.forEach(text.split(","), (time) =>
    stageTime(flag, time, stages).pipe(
      Effect.flatMap((stage) => {
        const parsed = stage ?? (time.trim() === "" ? Number.NaN : Number(time.trim()));

        return Number.isFinite(parsed) && parsed >= 0
          ? Effect.succeed(parsed)
          : Effect.fail(
              usage(`--${flag} needs seconds from 0, separated by commas, got "${text}".`),
            );
      }),
    ),
  );
