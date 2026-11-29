#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { examine } from "./check/report";
import { projectTypeProblems } from "./check/type-errors";
import { costOf } from "./svg/cost";
import type { Cost } from "./svg/cost";
import { BUDGET } from "./check/inspect-cost";
import { checkPixels, formatPerf, measurePerf, renderFrames } from "./frames";
import type { FrameTimes } from "./frames";
import { isRecord, parse } from "./params";
import type { Json, Param, Schema, Values } from "./params";
import { isStandardJsonSchema } from "./author/standard";
import type { StandardSchemaV1 } from "./author/standard";
import { describe, emitSvg, isScene } from "./render";
import type { LaneReport, Model, Problem, Scene, Severity, SvgWarning } from "./render";
import { momentsOf, namesOf, sourcesOf } from "./check/survey";
import { startTrace, stopTrace, traceOf } from "./svg/traced";
import { validateSvg } from "./svg/validate";
import { isSceneError } from "./model/scene-error";
import { hostOf } from "./host";
import { isObject, isString } from "./model/guards";
import { loadTypeGpu } from "./load-typegpu";
import { resolveInstalled } from "./installed";
import { isSetupError } from "./setup-error";

const host = hostOf();

const USAGE = `usage:
  svjeez svg <file> [--out file.svg] [--json] [params]
  svjeez dev <file> [--port 5173] [--out file.svg] [params]
  svjeez frames <file> [--times 0,0.5,1 | --count 6] [--out frames/] [--sheet] [--columns 4 (implies --sheet)] [--scale 2] [--color-scheme system|light|dark] [--background css] [params]
  svjeez check <file> [--json | --format json|text] [--fail-on error|warning] [--browser] [--at 0,1.5] [--times 0,0.5,1] [--color-scheme system|light|dark] [params]
  svjeez perf <file> [--ms 3000] [--windows 4] [--fail-under <fps>] [--json] [--color-scheme system|light|dark] [params]
  svjeez video <file> [--out scene.mp4] [--format mp4|webm] [--fps 30] [--loops 1] [--quality low|medium|high] [--pages 4] [--scale 2] [--preview] [--color-scheme system|light|dark] [--background css] [params]
  svjeez skill [--install [--dir .claude/skills]]
  svjeez version

<file> is an .svg, or a module whose default export is a scene from svjeez, an SVG string, or a function
returning either.
[params] is --params data.json and any number of --param key=value. They fill the module's exported \`params\` schema
(built with param from svjeez/params or a Standard Schema), are checked against it, and are passed to the default export; a key left out keeps its default.
--param sets one value that is not a list, and wins over the file.
Times are scene seconds, or the names of the scene's markers (scene({ markers: { handoff: 4.5 } }), then --times handoff,10). Without --times, frames takes --count frames (default 6) across one loop, or from 0 to the end of a scene that plays once (loop: false).
dev serves a preview with a scrubber and a timeline, and rebuilds it when a file beside it changes.
svg --json prints { svg, warnings, lanes }: the SVG, its warnings and every animated lane, in scene seconds.
video encodes --loops loops of the scene, through @svjeez/video. Its format follows --out's extension, else mp4.
--background transparent keeps alpha, in webm only.
video --pages N captures frames in N browser tabs at once (default 4): more is faster and uses more memory.
video --preview is a fast, small render for review loops: fps 12, scale 1, quality low. --fps, --scale and --quality still win over it.
On Node, .ts files load through tsx when it is installed.
check reads the scene model and emits its SVG once, with no browser, and prints one problem per line,
file:line:column  code  severity: message, with what to change on a fix: line below, then the count and the animated
lanes (css, or smil when a scene animates geometry, a filter or a gradient). --browser also measures the scene in
headless Chromium. --at 0,1.5 also describes what is on screen at those times. --times 0,0.5 adds moments to sample.
--json prints { ok, file, scene?, problems, lanes, cost?, measured?, frames?, timeline? }, cost being { animations, repaint, filters? }, filters the predicted filter raster a frame in millions of units² (21 fits a 60 fps frame). It exits 1 when any problem is an
error, the scene failing to build included. With --browser and no --times the browser measures 0, seven times across
the loop, just before the end, and the scene's keys.
perf plays the scene in headless Chromium for --ms in each of --windows windows spread across its duration, and prints fps, p95 frame ms, dropped %,
animations per frame, main-thread ms/s (style, smil, paint), the worst task, sizes, and the slowest window with its time range. --fail-under 55 exits 1 when fps is below 55.
--json prints the same as { fps, p95, dropped, main, style, smil, paint, worst, animations, duration, loops, size, windows, slowest }.
skill prints the agent skill for writing svjeez scenes; --install copies the svjeez and svjeez-taste skills into <dir>.${host.usage ? `\n\n${host.usage}` : ""}`;

const SCHEMES = ["system", "light", "dark"] as const;

const isScheme = (value: string): value is (typeof SCHEMES)[number] =>
  SCHEMES.some((scheme) => scheme === value);

const print = (message: string): void => {
  process.stdout.write(`${message}\n`);
};
const warn = (message: string): void => {
  process.stderr.write(`${message}\n`);
};

const fail = (message: string): never => {
  warn(message);
  process.exit(1);
};

type Built = string | Scene;

type Source = Model.Source;

type LoadedParams = Json | Values<Schema>;

type Build = (values?: LoadedParams) => Built | Promise<Built>;

interface TsxApi {
  register(): void;
}

const isTsxApi = (value: unknown): value is TsxApi =>
  isObject(value) && "register" in value && typeof value.register === "function";

const importModule = async (url: string): Promise<object> => {
  const module: unknown = await import(url);
  if (!isObject(module)) {
    throw new Error(`${url} did not export a module.`);
  }
  return module;
};

const isBuild = (value: unknown): value is Build => typeof value === "function";

type ParamsSchema = Schema | StandardSchemaV1;

const isParam = (p: unknown): p is Param => typeof p === "object" && p !== null && "kind" in p;

const isParamSchema = (value: unknown): value is Schema =>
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

interface ParamFlags {
  readonly params?: string;
  readonly param?: ReadonlyArray<string>;
}

const PARAM_OPTIONS = {
  params: { type: "string" },
  param: { type: "string", multiple: true },
} as const;

const paramArgs = ({ params, param = [] }: ParamFlags): Array<string> => [
  ...(params === undefined ? [] : ["--params", params]),
  ...param.flatMap((pair) => ["--param", pair]),
];

const paramValue = (
  key: string,
  raw: string,
  schema: ParamsSchema,
  propertyTypes: Map<string, string> | undefined,
): Json => {
  const asNumber = raw.trim() === "" ? Number.NaN : Number(raw);

  if (!isStandardSchema(schema)) {
    const declared = Object.hasOwn(schema, key) ? schema[key] : undefined;

    if (declared?.kind === "list") {
      fail(`--param ${key} is a list. Put lists in a JSON file and pass it with --params.`);
    }

    return declared?.kind === "number" && Number.isFinite(asNumber) ? asNumber : raw;
  }

  const kind = propertyTypes?.get(key);

  if (kind === "array") {
    fail(`--param ${key} is a list. Put lists in a JSON file and pass it with --params.`);
  }

  if ((kind === "number" || kind === "integer") && Number.isFinite(asNumber)) {
    return asNumber;
  }

  if (kind === "boolean") {
    if (raw === "true") {
      return true;
    }

    if (raw === "false") {
      return false;
    }
  }

  return raw;
};

const valuesFor = async (
  file: string,
  schema: ParamsSchema,
  flags: ParamFlags,
): Promise<LoadedParams | undefined> => {
  const text =
    flags.params === undefined
      ? "{}"
      : await readFile(flags.params, "utf8").catch(() =>
          fail(
            `--params ${flags.params}: no such file. Pass a JSON file of values for ${file}'s params.`,
          ),
        );

  const json = ((): Json => {
    try {
      // JSON.parse produces JSON values; its standard-library return type is any.
      // oxlint-disable-next-line typescript/no-unsafe-return
      return JSON.parse(text);
    } catch (error) {
      return fail(
        `--params ${flags.params} is not JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  })();

  const propertyTypes = isStandardSchema(schema) ? jsonSchemaPropertyTypes(schema) : undefined;

  const pairs = (flags.param ?? []).map((pair): [string, Json] => {
    const equals = pair.indexOf("=");

    if (equals < 1) {
      fail(`--param needs key=value, got "${pair}".`);
    }
    const key = pair.slice(0, equals);
    const raw = pair.slice(equals + 1);

    return [key, paramValue(key, raw, schema, propertyTypes)];
  });

  const given = isRecord(json)
    ? json
    : fail(`--params ${flags.params} needs a JSON object keyed by param name.`);

  const merged = { ...given, ...Object.fromEntries(pairs) };

  if (!isStandardSchema(schema)) {
    try {
      return parse(schema, merged);
    } catch (error) {
      return fail(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const result = await schema["~standard"].validate(merged);

  if (result.issues) {
    return fail(
      `${file}: ${result.issues.map((issue) => `${formatIssuePath(issue.path)}${issue.message}`).join("; ")}`,
    );
  }

  // SAFETY: schema["~standard"].validate() validated the input into the module's own params output type.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return result.value as LoadedParams;
};

const sceneDir = (file: string): string => {
  const dir = dirname(resolve(file));

  try {
    return realpathSync(dir);
  } catch {
    return dir;
  }
};

const loadValue = async (
  file: string,
  flags: ParamFlags = {},
  problem: (message: string) => never = fail,
): Promise<Built> => {
  const path = resolve(file);
  const given = flags.params !== undefined || (flags.param?.length ?? 0) > 0;

  if (!existsSync(path)) {
    fail(`${file}: no such file.`);
  }

  if (path.endsWith(".svg")) {
    if (given) {
      fail(`${file} is an SVG, so it has no params to fill. Pass the scene module instead.`);
    }

    return readFile(path, "utf8");
  }

  const url = pathToFileURL(path).href;

  await loadTypeGpu(dirname(path));

  const module = await importModule(url).catch(async (error: unknown) => {
    if (!isObject(error) || !("code" in error) || error.code !== "ERR_UNKNOWN_FILE_EXTENSION") {
      throw error;
    }

    const api = "tsx/esm/api";

    const loaded = await importModule(api)
      .catch(async (error: unknown) => {
        if (!isObject(error) || !("code" in error) || error.code !== "ERR_MODULE_NOT_FOUND") {
          throw error;
        }

        const manifest = createRequire(join(process.cwd(), "package.json")).resolve(
          "tsx/package.json",
        );

        const metadata: unknown = JSON.parse(await readFile(manifest, "utf8"));
        if (
          !isObject(metadata) ||
          !("exports" in metadata) ||
          !isObject(metadata.exports) ||
          !("./esm/api" in metadata.exports)
        ) {
          throw error;
        }
        const entry = metadata.exports["./esm/api"];
        if (!isObject(entry) || !("import" in entry)) {
          throw error;
        }
        const target = entry.import;
        const path = isString(target)
          ? target
          : isObject(target) && "default" in target && isString(target.default)
            ? target.default
            : undefined;
        if (!path) {
          throw error;
        }

        return importModule(new URL(path, pathToFileURL(manifest)).href);
      })
      .catch(() => {
        if (process.env.SVJEEZ_REEXEC !== "1") {
          const self = import.meta.filename;

          const rerun = spawnSync("bun", [self, ...process.argv.slice(2)], {
            stdio: "inherit",
            env: { ...process.env, SVJEEZ_REEXEC: "1" },
          });

          if (!rerun.error) {
            process.exit(rerun.status ?? 1);
          }
        }

        return fail(
          `Node cannot load ${file}. Install tsx, run \`bunx --bun svjeez\`, or compile it to .js first.`,
        );
      });

    if (!isTsxApi(loaded)) {
      return fail("tsx/esm/api has no register().");
    }
    loaded.register();

    return importModule(new URL("?svjeez-tsx", url).href);
  });

  const schema =
    isObject(module) && "params" in module && isParamsSchema(module.params)
      ? module.params
      : undefined;

  if (given && !schema) {
    fail(
      `${file} has no \`export const params\` schema, so --params and --param have nothing to fill. Declare one with param from svjeez/params or a Standard Schema, or drop the flags.`,
    );
  }

  const values = schema ? await valuesFor(file, schema, flags) : undefined;

  const exported = isObject(module) && "default" in module ? module.default : undefined;
  const value = isBuild(exported)
    ? await (values === undefined ? exported() : exported(values))
    : exported;

  if (isScene(value) || isString(value)) {
    return value;
  }

  return problem(
    `${file} must export default a scene, as in \`export default scene({ ... }, () => ...)\`, an SVG string, or a function that returns either.`,
  );
};

const loadBuilt = async (
  file: string,
  flags: ParamFlags = {},
  onWarning = (warning: SvgWarning): void => warn(`warning: ${warning.message}`),
  onLane?: (lane: LaneReport) => void,
): Promise<{ readonly svg: string; readonly scene?: Scene }> => {
  const value = await loadValue(file, flags);

  if (isScene(value)) {
    return {
      svg: emitSvg(value, {
        onWarning,
        ...(onLane && { onLane }),
        sources: Boolean(traceOf()?.within ?? traceOf()?.sources),
      }),
      scene: value,
    };
  }

  return { svg: value };
};

const loadSvg = async (file: string, flags: ParamFlags = {}): Promise<string> =>
  (await loadBuilt(file, flags)).svg;

const number = (flag: string, value: string | undefined): number | undefined => {
  if (value === undefined) {
    return undefined;
  }
  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : fail(`--${flag} needs a number, got "${value}".`);
};

type Markers = Readonly<Record<string, number>>;

/** A time written as seconds, or as the name of one of the scene's markers. */
const timeOf = (flag: string, text: string, markers: Markers): number | undefined => {
  const name = text.trim();

  if (Object.hasOwn(markers, name)) {
    return markers[name];
  }

  if (name !== "" && Number.isNaN(Number(name))) {
    const known = Object.keys(markers);

    return fail(
      `--${flag} has "${name}", which is neither a number nor a marker of the scene. ${
        known.length === 0
          ? "The scene has no markers; add them with scene({ markers: { name: seconds } })."
          : `Known markers: ${known.join(", ")}.`
      }`,
    );
  }

  return undefined;
};

const when = (
  times: string | undefined,
  count: string | undefined,
  markers: Markers = {},
): FrameTimes => {
  if (times !== undefined && count !== undefined) {
    fail("Pass --times or --count, not both.");
  }

  if (times !== undefined) {
    return {
      times: times
        .split(",")
        .map((time) =>
          time.trim() === ""
            ? fail(`--times has an empty entry: "${times}".`)
            : (timeOf("times", time, markers) ??
              number("times", time.trim()) ??
              fail("--times needs a time.")),
        ),
    };
  }
  const frames = number("count", count) ?? 6;

  return Number.isInteger(frames) && frames > 0
    ? { count: frames }
    : fail(`--count needs a positive whole number, got ${frames}.`);
};

const reportWarnings = (warnings: ReadonlyArray<string>): void => {
  for (const warning of warnings) {
    warn(`warning: ${warning}`);
  }
};

const report = (svg: string): void => reportWarnings(validateSvg(svg).warnings);

interface SvgBuild {
  readonly svg: string;
  readonly warnings: ReadonlyArray<string>;
  readonly lanes: ReadonlyArray<LaneReport>;
  readonly duration?: number;
  readonly loop?: boolean;
}

const loadBuild = async (file: string, flags: ParamFlags, sources = false): Promise<SvgBuild> => {
  const diagnosed: Array<string> = [];
  const lanes: Array<LaneReport> = [];

  startTrace({ within: sources && !file.endsWith(".svg") ? sceneDir(file) : undefined });

  try {
    const built = await loadBuilt(
      file,
      flags,
      (warning) => diagnosed.push(warning.message),
      (lane) => lanes.push(lane),
    );

    return {
      svg: built.svg,
      warnings: [...diagnosed, ...validateSvg(built.svg).warnings],
      lanes,
      ...(built.scene && { duration: built.scene.duration, loop: built.scene.loop }),
    };
  } finally {
    stopTrace();
  }
};

const svgCommand = async (args: Array<string>): Promise<void> => {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: "string", short: "o" },
      json: { type: "boolean" },
      ...PARAM_OPTIONS,
    },
  });

  const built = await loadBuild(positionals[0] ?? fail(USAGE), values, values.json);

  if (!values.json) {
    reportWarnings(built.warnings);
  }

  if (values.out) {
    await mkdir(dirname(resolve(values.out)), { recursive: true });
    await writeFile(values.out, built.svg);
  }

  if (values.json) {
    print(JSON.stringify(built));
  } else if (!values.out) {
    process.stdout.write(built.svg);
  }
};

const parseScheme = (value: string | undefined) =>
  value === undefined
    ? undefined
    : isScheme(value)
      ? value
      : fail(`--color-scheme is system, light or dark, got "${value}".`);

type VideoFn = (
  svg: string,
  options: {
    format: string;
    fps?: number;
    loops?: number;
    quality?: string;
    pages?: number;
    scale?: number;
    scheme?: string;
    background?: string;
  },
) => Promise<{
  bytes: Uint8Array;
  codec: string;
  frames: number;
  duration: number;
  scheme: string;
}>;

interface VideoModule {
  readonly video?: VideoFn;
}

const VIDEO = "@svjeez/video";

const loadOptional = async (name: string, command: string): Promise<object> => {
  const carried = host.module?.(name);

  if (carried) {
    return carried;
  }

  const path =
    resolveInstalled(name, join(process.cwd(), "package.json")) ??
    resolveInstalled(name, import.meta.filename) ??
    fail(`svjeez ${command} needs ${name}. Install it with \`npm i -D ${name}\`.`);

  return importModule(pathToFileURL(path).href);
};

const videoCommand = async (args: Array<string>): Promise<void> => {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: "string", short: "o" },
      format: { type: "string" },
      fps: { type: "string" },
      loops: { type: "string" },
      quality: { type: "string" },
      pages: { type: "string" },
      scale: { type: "string" },
      preview: { type: "boolean" },
      "color-scheme": { type: "string" },
      background: { type: "string" },
      ...PARAM_OPTIONS,
    },
  });

  const file = positionals[0] ?? fail(USAGE);
  const extension = values.out ? extname(values.out).slice(1) : "";
  const named = extension === "mp4" || extension === "webm" ? extension : undefined;
  const format = values.format ?? named ?? "mp4";

  if (named && named !== format) {
    fail(`--format ${format} doesn't match --out ${values.out}. Pass one, or make them agree.`);
  }
  const out = values.out ?? `${basename(file, extname(file))}.${format}`;
  const scheme = parseScheme(values["color-scheme"]);
  const loaded: VideoModule = await loadOptional(VIDEO, "video");
  const encode = loaded.video ?? fail(`${VIDEO} has no video().`);
  const svg = await loadSvg(file, values);
  report(svg);

  const video = await encode(svg, {
    format,
    fps: number("fps", values.fps) ?? (values.preview ? 12 : undefined),
    loops: number("loops", values.loops),
    quality: values.quality ?? (values.preview ? "low" : undefined),
    pages: number("pages", values.pages),
    scale: number("scale", values.scale) ?? (values.preview ? 1 : undefined),
    scheme,
    background: values.background,
  });

  await mkdir(dirname(resolve(out)), { recursive: true });
  await writeFile(out, video.bytes);
  print(
    `${out}: ${video.codec}, ${video.frames} frames, ${Number(video.duration.toFixed(3))}s, ${video.scheme}`,
  );
};

const framesCommand = async (args: Array<string>): Promise<void> => {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      times: { type: "string", short: "t" },
      count: { type: "string", short: "n" },
      out: { type: "string", short: "o", default: "frames" },
      sheet: { type: "boolean" },
      columns: { type: "string" },
      scale: { type: "string" },
      "color-scheme": { type: "string" },
      background: { type: "string" },
      ...PARAM_OPTIONS,
    },
  });

  const scheme = parseScheme(values["color-scheme"]);
  const built = await loadBuilt(positionals[0] ?? fail(USAGE), values);
  const svg = built.svg;
  report(svg);

  const {
    duration,
    loops,
    scheme: resolvedScheme,
    frames,
    sheet,
  } = await renderFrames(svg, {
    ...when(values.times, values.count, built.scene?.markers),
    duration: built.scene?.duration,
    scale: number("scale", values.scale),
    scheme,
    background: values.background,
    sheet:
      values.sheet || values.columns !== undefined
        ? { columns: number("columns", values.columns) }
        : false,
  });

  await mkdir(values.out, { recursive: true });

  for (const name of await readdir(values.out)) {
    if (/^frame-\d+-\d+_\d+s\.png$/.test(name) || name === "sheet.png") {
      await rm(join(values.out, name));
    }
  }

  const written = await Promise.all(
    frames.map(async ({ time, png }, index) => {
      const path = join(
        values.out,
        `frame-${String(index).padStart(2, "0")}-${time.toFixed(3).replace(".", "_")}s.png`,
      );

      await writeFile(path, png);

      return path;
    }),
  );

  if (sheet) {
    written.push(join(values.out, "sheet.png"));
    await writeFile(join(values.out, "sheet.png"), sheet);
  }

  const length = `${Number(duration.toFixed(3))}s`;

  print(
    `${loops ? `loop ${length}` : `plays once, ${length}, last frame held`}, ${resolvedScheme}\n${written.join("\n")}`,
  );
};

const perfCommand = async (args: Array<string>): Promise<void> => {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      ms: { type: "string" },
      windows: { type: "string" },
      "fail-under": { type: "string" },
      json: { type: "boolean" },
      "color-scheme": { type: "string" },
      ...PARAM_OPTIONS,
    },
  });

  const file = positionals[0] ?? fail(USAGE);
  const scheme = parseScheme(values["color-scheme"]);
  const ms = number("ms", values.ms) ?? 3000;
  const windows = number("windows", values.windows) ?? 4;
  const under = number("fail-under", values["fail-under"]);

  if (!(ms > 0)) {
    fail(`--ms needs a positive number of milliseconds, got ${ms}.`);
  }

  if (!(Number.isInteger(windows) && windows > 0)) {
    fail(`--windows needs a positive whole number, got ${windows}.`);
  }

  if (under !== undefined && !(under > 0)) {
    fail(`--fail-under needs a positive fps, got ${under}.`);
  }

  const built = await loadBuilt(file, values);

  if (!values.json) {
    report(built.svg);
  }

  const result = await measurePerf(built.svg, {
    ms,
    windows,
    scheme,
    duration: built.scene?.duration,
    loops: built.scene?.loop,
  });

  print(values.json ? JSON.stringify({ file, ...result }) : formatPerf(result));

  if (under !== undefined && result.fps < under) {
    if (!values.json) {
      warn(`${file}: ${result.fps.toFixed(1)} fps is under --fail-under ${under}.`);
    }
    process.exit(1);
  }
};

const SKILLS = fileURLToPath(new URL("../skills", import.meta.url));
const SKILL = join(SKILLS, "svjeez");

const skillCommand = async (args: Array<string>): Promise<void> => {
  const { values } = parseArgs({
    args,
    options: {
      install: { type: "boolean" },
      dir: { type: "string", default: join(".claude", "skills") },
    },
  });

  const carried = await host.skill?.();

  if (!values.install) {
    process.stdout.write(
      carried?.get("svjeez/SKILL.md") ??
        carried?.get("SKILL.md") ??
        (await readFile(join(SKILL, "SKILL.md"), "utf8")),
    );

    return;
  }

  const root = resolve(values.dir);

  if (carried) {
    const base = carried.has("svjeez/SKILL.md") ? root : resolve(root, "svjeez");

    for (const [path, text] of carried) {
      await mkdir(dirname(join(base, path)), { recursive: true });
      await writeFile(join(base, path), text);
    }
  } else {
    const entries = await readdir(SKILLS, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      await cp(join(SKILLS, entry.name), resolve(root, entry.name), {
        recursive: true,
        force: true,
      });
    }
  }
  print(`installed the svjeez skills in ${relative(process.cwd(), root) || "."}`);
};

const CUES = 48;

const parseTimes = (flag: string, text: string, markers: Markers = {}): Array<number> =>
  text.split(",").map((time) => {
    const named = timeOf(flag, time, markers);
    const parsed = named ?? (time.trim() === "" ? Number.NaN : Number(time.trim()));

    return Number.isFinite(parsed) && parsed >= 0
      ? parsed
      : fail(`--${flag} needs seconds from 0, separated by commas, got "${text}".`);
  });

const thrownAt = (error: Error, file: string): Source | undefined => {
  const stack = error.stack ?? "";
  const folder = dirname(resolve(file));

  for (const line of stack.split("\n")) {
    const match = /\(?((?:file:\/\/)?[^\s()]+?):(\d+):(\d+)\)?\s*$/.exec(line);

    const location = match?.[1];
    if (location === undefined) {
      continue;
    }

    const path = location.startsWith("file://")
      ? fileURLToPath(location.replace(/\?.*$/, ""))
      : location;

    if (path.startsWith(folder) && !path.includes("node_modules")) {
      return { file: path, line: Number(match?.[2]), column: Number(match?.[3]) };
    }
  }

  return undefined;
};

const compileError = (error: Error, file: string): Problem => {
  const told = isSceneError(error) ? error : undefined;
  const source = told?.source ?? thrownAt(error, file);

  return {
    code: "compile-error",
    severity: "error",
    key: told?.key ?? "",
    ...(source && { source }),
    message: told?.problem ?? error.message,
    fix:
      told?.fix ??
      "Fix what the message names; the scene must build before anything else can be checked.",
  };
};

const RANKS: ReadonlyArray<Severity> = ["error", "warning", "info"];
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const shown = (t: number) => Number(t.toFixed(3));

interface Report {
  readonly ok: boolean;
  readonly file: string;
  readonly scene?: { readonly size: Model.Vec; readonly duration: number; readonly loop: boolean };
  readonly problems: ReadonlyArray<Problem>;
  readonly lanes: ReadonlyArray<LaneReport>;
  readonly cost?: Cost;
  readonly measured?: { readonly duration: number; readonly times: ReadonlyArray<number> };
  readonly frames?: ReturnType<typeof describe>["frames"];
  readonly timeline?: ReturnType<typeof describe>["timeline"];
}

const checkCommand = async (args: Array<string>): Promise<void> => {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      times: { type: "string", short: "t" },
      at: { type: "string" },
      json: { type: "boolean" },
      format: { type: "string" },
      "fail-on": { type: "string" },
      browser: { type: "boolean" },
      "color-scheme": { type: "string" },
      ...PARAM_OPTIONS,
    },
  });

  const format = values.format ?? (values.json ? "json" : "text");

  if (format !== "json" && format !== "text") {
    fail(`--format is text or json, got "${format}".`);
  }

  const failOn = values["fail-on"] ?? "error";

  if (failOn !== "error" && failOn !== "warning") {
    fail(`--fail-on is error or warning, got "${failOn}".`);
  }

  const asJson = format === "json";

  const file = positionals[0] ?? fail(USAGE);
  const scheme = parseScheme(values["color-scheme"]);
  let times: Array<number> | undefined;
  let at: Array<number> | undefined;
  const found: Array<Problem> = [];
  let model: Scene | undefined;
  let svgText: string | undefined;
  let lanes: ReadonlyArray<LaneReport> = [];
  let cost: Cost | undefined;
  let measured: Report["measured"];

  startTrace({ within: file.endsWith(".svg") ? undefined : sceneDir(file), sources: true });

  try {
    const value = await loadValue(file, values, (message) => {
      throw new Error(message);
    });

    const markers = isScene(value) ? value.markers : undefined;
    times = values.times === undefined ? undefined : parseTimes("times", values.times, markers);
    at = values.at === undefined ? undefined : parseTimes("at", values.at, markers);

    if (isScene(value)) {
      model = value;
      const examined = examine(value, times);

      found.push(...examined.problems);
      lanes = examined.lanes;
      cost = examined.cost;
      svgText = examined.svg;
    } else {
      svgText = value;
      cost = costOf(value);

      for (const warning of validateSvg(value).warnings) {
        found.push({
          code: "compile-warning",
          severity: "warning",
          key: "",
          message: warning,
          fix: "Change what the warning names.",
        });
      }
    }
  } catch (error) {
    found.push(compileError(error instanceof Error ? error : new Error(String(error)), file));
  } finally {
    stopTrace();
  }

  if (!file.endsWith(".svg")) {
    const typed = await (host.check ?? projectTypeProblems)(resolve(file));

    if (typed) {
      found.unshift(...typed);
    } else if (!values.json) {
      warn("type check skipped: no TypeScript 7 installed beside the scene");
    }
  }

  if (values.browser && svgText !== undefined) {
    const sources = model ? sourcesOf(model) : new Map<string, Source>();

    const cues = model
      ? momentsOf(model)
          .filter((t) => t < model.duration)
          .filter((_, i, all) => all.length <= CUES || i % Math.ceil(all.length / CUES) === 0)
      : undefined;

    const pixels = await checkPixels(svgText, {
      duration: model?.duration,
      ...(times ? { times } : cues && { cues }),
      scheme,
    });

    measured = { duration: pixels.duration, times: pixels.times };
    const said = new Set(found.map((f) => `${f.code} ${f.key}`));

    for (const browser of pixels.problems) {
      const source = sources.get(browser.key) ?? browser.source;
      const mapped = { ...browser, ...(source && { source }) };

      if (mapped.key === "" || !said.has(`${mapped.code} ${mapped.key}`)) {
        found.push(mapped);
      }
    }
  }

  const where = (source: Source | undefined): Source | undefined =>
    source && {
      ...source,
      file: source.file === "" ? file : relative(process.cwd(), source.file) || source.file,
    };

  const placed = found
    .map((f, index) => ({
      f: {
        ...f,
        ...(f.source && { source: where(f.source) }),
        ...(f.related && {
          related: f.related.map((r) => (r.source ? { ...r, source: where(r.source) } : r)),
        }),
      },
      index,
    }))
    .sort((a, b) => RANKS.indexOf(a.f.severity) - RANKS.indexOf(b.f.severity) || a.index - b.index)
    .map(({ f }) => f);

  const placedLanes = lanes.map((lane) => ({
    ...lane,
    ...(lane.source && { source: where(lane.source) }),
  }));

  const by = (severity: Severity) => placed.filter((f) => f.severity === severity);
  const described = model && at ? describe(model, at) : undefined;

  const report: Report = {
    ok: by("error").length === 0 && (failOn !== "warning" || by("warning").length === 0),
    file,
    ...(model && { scene: { size: model.size, duration: model.duration, loop: model.loop } }),
    problems: placed,
    lanes: placedLanes,
    ...(cost && { cost }),
    ...(measured && { measured }),
    ...(described && { frames: described.frames, timeline: described.timeline }),
  };

  if (asJson) {
    print(JSON.stringify(report, null, 2));
  } else {
    const place = (source: Source | undefined): string =>
      source
        ? `${source.file}:${source.line}${source.column === undefined ? "" : `:${source.column}`}`
        : file;

    for (const f of placed) {
      print(`${place(f.source)}  ${f.code}  ${f.severity}: ${f.message}\n    fix: ${f.fix}`);
    }

    const first = measured?.times[0];
    const last = measured?.times.at(-1);
    const how = measured
      ? `; loop ${shown(measured.duration)}s, measured at ${measured.times.length > 12 && first !== undefined && last !== undefined ? `${measured.times.length} times from ${shown(first)}s to ${shown(last)}s` : measured.times.map(shown).join(", ")}`
      : "; model only";

    print(
      `${plural(by("error").length, "error")}, ${plural(by("warning").length, "warning")}, ${by("info").length} info${how}`,
    );

    if (cost) {
      print(
        `cost: ${plural(cost.animations, "animation")}, ${cost.repaint} repaint${cost.filters === undefined ? "" : `, filters ${cost.filters}M of ${BUDGET / 1e6}M a frame`}`,
      );
    }

    if (model) {
      const names = namesOf(model);
      const smil = placedLanes.filter((lane) => lane.backend === "smil");

      print(`lanes: ${placedLanes.length - smil.length} css, ${smil.length} smil`);

      for (const lane of smil) {
        print(
          `  smil  ${lane.lane} on ${names.get(lane.key) ?? `"${lane.key}"`}${lane.source ? `  ${lane.source.file}:${lane.source.line}` : ""}`,
        );
      }
    }

    if (described) {
      print(`\n${described.text}`);
    } else if (values.at !== undefined) {
      print(
        found.some((f) => f.code === "compile-error")
          ? "\n--at describes the scene once it builds; fix the compile error above first."
          : "\n--at describes a scene model; this file is SVG, so there is nothing to describe.",
      );
    }
  }

  if (!report.ok) {
    process.exitCode = 1;
  }
};

const devCommand = async (args: Array<string>): Promise<void> => {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { port: { type: "string" }, out: { type: "string", short: "o" }, ...PARAM_OPTIONS },
  });

  const file = positionals[0] ?? fail(USAGE);
  const port = number("port", values.port ?? process.env.PORT);

  if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port < 65_536)) {
    fail(`--port needs a whole number from 0 to 65535, got ${port}.`);
  }
  const self = import.meta.filename;
  const { dev } = await import("./dev");

  await dev({
    file,
    command: host.self ?? [process.execPath, ...process.execArgv, self],
    args: paramArgs(values),
    files: values.params === undefined ? [] : [values.params],
    dirs: self.endsWith(".ts") ? [import.meta.dirname] : [],
    port,
    out: values.out,
  });
};

const versionCommand = async (): Promise<void> => {
  if (host.version) {
    return print(host.version);
  }

  for (const at of ["./package.json", "../package.json"]) {
    const text = await readFile(new URL(at, import.meta.url), "utf8").catch(() => undefined);

    if (text !== undefined) {
      const metadata: unknown = JSON.parse(text);
      if (isObject(metadata) && "version" in metadata && isString(metadata.version)) {
        return print(metadata.version);
      }
    }
  }

  print("unknown");
};

const COMMANDS = new Map([
  ["svg", svgCommand],
  ["dev", devCommand],
  ["check", checkCommand],
  ["frames", framesCommand],
  ["perf", perfCommand],
  ["video", videoCommand],
  ["skill", skillCommand],
  ["version", versionCommand],
  ...(host.commands ?? []),
]);

const [command = "", ...args] = process.argv.slice(2);
const HELP = new Set(["help", "--help", "-h"]);

if (HELP.has(command) || args.some((arg) => arg === "--help" || arg === "-h")) {
  print(USAGE);
  process.exit(0);
}

const run = COMMANDS.get(command) ?? (() => fail(USAGE));

/** A flag the command doesn't take is the caller's slip, not a crash: say which, and how the command is called. */
const isArgError = (error: Error): boolean =>
  "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS");

await run(args).catch((error_: unknown) => {
  const error = error_ instanceof Error ? error_ : new Error(String(error_));
  return fail(
    isArgError(error)
      ? `svjeez ${command}: ${error.message}\n\n${USAGE}`
      : isSetupError(error)
        ? error.message
        : (error.stack ?? error.message),
  );
});
