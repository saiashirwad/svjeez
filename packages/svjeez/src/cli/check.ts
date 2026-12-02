import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Console, Effect } from "effect";
import { Command, Flag } from "effect/cli";
import { BUDGET } from "../check/inspect-cost";
import { examine } from "../check/report";
import { momentsOf, namesOf, sourcesOf } from "../check/survey";
import { projectTypeProblems } from "../check/type-errors";
import { checkPixels } from "../frames";
import { hostOf } from "../host";
import { isSceneError } from "../model/scene-error";
import { describe, isScene } from "../render";
import type { LaneReport, Model, Problem, Scene, Severity } from "../render";
import { costOf } from "../svg/cost";
import { rateNote } from "../svg/rate";
import type { Cost } from "../svg/cost";
import { validateSvg } from "../svg/validate";
import { PARAM_FLAGS, TIMES, colorScheme, optional, sceneFile, times, toggle } from "./flags";
import { checkTimes, loadValue, sceneDir, stageTimes } from "./load";
import { attempt, exitCode, traced } from "./runtime";

type Source = Model.Source;

/** The most moments the browser samples from the scene's own keys. */
const CUES = 48;

const RANKS: ReadonlyArray<Severity> = ["error", "warning", "info"];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const shown = (t: number) => Number(t.toFixed(3));

const thrownAt = (error: Error, file: string): Source | undefined => {
  const folder = dirname(resolve(file));

  for (const line of (error.stack ?? "").split("\n")) {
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

const missingOwn = /Cannot find (?:package|module) '(svjeez|@svjeez\/[^'/]+)(?:\/[^']*)?'/;

const compileError = (error: Error, file: string): Problem => {
  const told = isSceneError(error) ? error : undefined;
  const missing = missingOwn.exec(error.message)?.[1];
  const source = told?.source ?? thrownAt(error, file);

  return {
    code: "compile-error",
    severity: "error",
    key: told?.key ?? "",
    ...(source && { source }),
    message: told?.problem ?? error.message,
    fix:
      told?.fix ??
      (missing === undefined
        ? "Fix what the message names; the scene must build before anything else can be checked."
        : `Install it beside the scene (npm install ${missing}), or use the single-file binary (@svjeez/bin), which runs scenes from any folder.`),
  };
};

/** What the scene file gave, before types and the browser add to it. */
interface Examined {
  readonly problems: ReadonlyArray<Problem>;
  readonly lanes: ReadonlyArray<LaneReport>;
  readonly model?: Scene;
  readonly svg?: string;
  readonly cost?: Cost;
  readonly times?: ReadonlyArray<number>;
  readonly at?: ReadonlyArray<number>;
}

interface Report {
  readonly ok: boolean;
  readonly file: string;
  readonly scene?: {
    readonly size: Model.Vec;
    readonly duration: number;
    readonly loop: boolean;
    readonly speed?: number;
  };
  readonly problems: ReadonlyArray<Problem>;
  readonly lanes: ReadonlyArray<LaneReport>;
  readonly cost?: Cost;
  readonly measured?: { readonly duration: number; readonly times: ReadonlyArray<number> };
  readonly frames?: ReturnType<typeof describe>["frames"];
  readonly timeline?: ReturnType<typeof describe>["timeline"];
}

const checkFlags = {
  file: sceneFile,
  times: times(`moments to sample beside the scene's own: ${TIMES}`),
  at: optional(
    Flag.String("at").pipe(
      Flag.withDescription(`also describe what is on screen at these times: ${TIMES}`),
    ),
  ),
  json: toggle("json", "the same as --format json"),
  format: optional(
    Flag.Literals("format", ["json", "text"]).pipe(
      Flag.withDescription(
        "json prints { ok, file, scene?, problems, lanes, cost?, measured?, frames?, timeline? }, cost being { animations, repaint, filters? }, filters the predicted filter raster a frame in millions of units² (21 fits a 60 fps frame)",
      ),
    ),
  ),
  "fail-on": Flag.Literals("fail-on", ["error", "warning"]).pipe(
    Flag.withDefault("error"),
    Flag.withDescription("the lowest severity that makes check exit 1"),
  ),
  browser: toggle(
    "browser",
    "also measure the scene in headless Chromium: without --times at 0, seven times across the loop, just before the end, and the scene's keys",
  ),
  "color-scheme": colorScheme,
  ...PARAM_FLAGS,
};

type CheckValues = Command.Command.Config.Infer<typeof checkFlags>;

/** Builds the scene and checks its model. A scene that fails to build is a compile error, not the end of the run. */
const examineFile = Effect.fn("examineFile")(function* (values: CheckValues) {
  const value = yield* loadValue(values.file, values);
  const stages = isScene(value) ? stageTimes(value) : undefined;
  const sampled =
    values.times === undefined ? undefined : yield* checkTimes("times", values.times, stages);
  const at = values.at === undefined ? undefined : yield* checkTimes("at", values.at, stages);

  if (isScene(value)) {
    const examined = examine(value, sampled);

    return {
      problems: examined.problems,
      lanes: examined.lanes,
      model: value,
      svg: examined.svg,
      cost: examined.cost,
      times: sampled,
      at,
    } satisfies Examined;
  }

  return {
    problems: validateSvg(value).warnings.map((message): Problem => ({
      code: "compile-warning",
      severity: "warning",
      key: "",
      message,
      fix: "Change what the warning names.",
    })),
    lanes: [],
    svg: value,
    cost: costOf(value),
    times: sampled,
    at,
  } satisfies Examined;
});

const failedBuild = (error: unknown, file: string): Examined => ({
  problems: [compileError(error instanceof Error ? error : new Error(String(error)), file)],
  lanes: [],
});

/** What the browser found, added to the model's problems without repeating them. */
const measure = Effect.fn("measure")(function* (
  examined: Examined,
  found: ReadonlyArray<Problem>,
  scheme: CheckValues["color-scheme"],
) {
  const { model, svg } = examined;

  if (svg === undefined) {
    return { problems: found, measured: undefined };
  }

  const sources = model ? sourcesOf(model) : new Map<string, Source>();
  const cues = model
    ? momentsOf(model)
        .filter((t) => t < model.duration)
        .filter((_, i, all) => all.length <= CUES || i % Math.ceil(all.length / CUES) === 0)
    : undefined;

  const pixels = yield* attempt(() =>
    checkPixels(svg, {
      duration: model?.duration,
      ...(examined.times ? { times: [...examined.times] } : cues && { cues }),
      scheme,
    }),
  );

  const said = new Set(found.map((f) => `${f.code} ${f.key}`));
  const added = pixels.problems
    .map((browser) => {
      const source = sources.get(browser.key) ?? browser.source;

      return { ...browser, ...(source && { source }) };
    })
    .filter((problem) => problem.key === "" || !said.has(`${problem.code} ${problem.key}`));

  return {
    problems: [...found, ...added],
    measured: { duration: pixels.duration, times: pixels.times },
  };
});

const textReport = (
  report: Report,
  examined: Examined,
  described: ReturnType<typeof describe> | undefined,
  askedAt: boolean,
): string => {
  const { file, problems, lanes, measured, cost } = report;
  const by = (severity: Severity) => problems.filter((f) => f.severity === severity).length;
  const place = (source: Source | undefined): string =>
    source
      ? `${source.file}:${source.line}${source.column === undefined ? "" : `:${source.column}`}`
      : file;

  const speed =
    report.scene?.speed === undefined
      ? ""
      : ` (${rateNote(report.scene.duration, report.scene.speed)})`;
  const first = measured?.times[0];
  const last = measured?.times.at(-1);
  const how = measured
    ? `; loop ${shown(measured.duration)}s${speed}, measured at ${measured.times.length > 12 && first !== undefined && last !== undefined ? `${measured.times.length} times from ${shown(first)}s to ${shown(last)}s` : measured.times.map(shown).join(", ")}`
    : "; model only";

  const smil = lanes.filter((lane) => lane.backend === "smil");
  const names = examined.model ? namesOf(examined.model) : undefined;

  return [
    ...problems.map(
      (f) => `${place(f.source)}  ${f.code}  ${f.severity}: ${f.message}\n    fix: ${f.fix}`,
    ),
    `${plural(by("error"), "error")}, ${plural(by("warning"), "warning")}, ${by("info")} info${how}`,
    ...(cost
      ? [
          `cost: ${plural(cost.animations, "animation")}, ${cost.repaint} repaint${cost.filters === undefined ? "" : `, filters ${cost.filters}M of ${BUDGET / 1e6}M a frame`}`,
        ]
      : []),
    ...(names
      ? [
          `lanes: ${lanes.length - smil.length} css, ${smil.length} smil${speed}`,
          ...smil.map(
            (lane) =>
              `  smil  ${lane.lane} on ${names.get(lane.key) ?? `"${lane.key}"`}${lane.source ? `  ${lane.source.file}:${lane.source.line}` : ""}`,
          ),
        ]
      : []),
    ...(described
      ? [`\n${described.text}`]
      : askedAt
        ? [
            problems.some((f) => f.code === "compile-error")
              ? "\n--at describes the scene once it builds; fix the compile error above first."
              : "\n--at describes a scene model; this file is SVG, so there is nothing to describe.",
          ]
        : []),
  ].join("\n");
};

export const check = Command.make(
  "check",
  checkFlags,
  Effect.fn("check")(function* (values) {
    const { file } = values;
    const asJson = (values.format ?? (values.json ? "json" : "text")) === "json";
    const within = file.endsWith(".svg") ? undefined : yield* sceneDir(file);

    const examined = yield* examineFile(values).pipe(
      traced({ within, sources: true }),
      Effect.catchTag("NotAScene", ({ message }) =>
        Effect.succeed(failedBuild(new Error(message), file)),
      ),
      Effect.catchDefect((defect) => Effect.succeed(failedBuild(defect, file))),
    );

    const check = hostOf().check ?? projectTypeProblems;
    const typed = file.endsWith(".svg") ? [] : yield* attempt(() => check(resolve(file)));

    if (typed === undefined && !values.json) {
      yield* Console.error("type check skipped: no TypeScript 7 installed beside the scene");
    }

    const found = [...(typed ?? []), ...examined.problems];
    const { problems, measured } = values.browser
      ? yield* measure(examined, found, values["color-scheme"])
      : { problems: found, measured: undefined };

    const where = (source: Source | undefined): Source | undefined =>
      source && {
        ...source,
        file: source.file === "" ? file : relative(process.cwd(), source.file) || source.file,
      };

    const placed = problems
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
      .sort(
        (a, b) => RANKS.indexOf(a.f.severity) - RANKS.indexOf(b.f.severity) || a.index - b.index,
      )
      .map(({ f }) => f);

    const lanes = examined.lanes.map((lane) => ({
      ...lane,
      ...(lane.source && { source: where(lane.source) }),
    }));

    const count = (severity: Severity) => placed.filter((f) => f.severity === severity).length;
    const { model } = examined;
    const described = model && examined.at ? describe(model, [...examined.at]) : undefined;

    const report: Report = {
      ok: count("error") === 0 && (values["fail-on"] !== "warning" || count("warning") === 0),
      file,
      ...(model && {
        scene: {
          size: model.size,
          duration: model.duration,
          loop: model.loop,
          ...(model.speed !== undefined && { speed: model.speed }),
        },
      }),
      problems: placed,
      lanes,
      ...(examined.cost && { cost: examined.cost }),
      ...(measured && { measured }),
      ...(described && { frames: described.frames, timeline: described.timeline }),
    };

    yield* Console.log(
      asJson
        ? JSON.stringify(report, null, 2)
        : textReport(report, examined, described, values.at !== undefined),
    );

    if (!report.ok) {
      yield* exitCode(1);
    }
  }),
).pipe(
  Command.withDescription(
    "Read the scene model and emit its SVG once, with no browser, and print one problem per line: file:line:column  code  severity: message, with what to change on a fix: line below, then the count and the animated lanes (css, or smil when a scene animates geometry, a filter or a gradient). Exits 1 when any problem is an error, the scene failing to build included.",
  ),
);
