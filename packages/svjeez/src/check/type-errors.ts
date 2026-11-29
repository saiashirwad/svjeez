import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { API, Diagnostic, Program, flattenDiagnosticMessage } from "typescript/async";
import { resolveInstalled } from "../installed";
import type { Problem } from "./inspect-context";

/** The parts of TypeScript 7's "typescript/async" API used here; it runs the native compiler in a child process. */
export interface Compiler {
  readonly API: typeof API;
  readonly flattenDiagnosticMessage: typeof flattenDiagnosticMessage;
}

/** Explains a diagnostic with a fix; returns undefined to fall back to the generic one. */
export type Hint = (diagnostic: Diagnostic, message: string) => string | undefined;

const COLORS =
  'Colors are hex literals: write "#RRGGBB" where it is used, mark the array or object that holds them `as const`, or type it as Color from svjeez.';

const fixFor = (diagnostic: Diagnostic, message: string, hint?: Hint): string => {
  const given = hint?.(diagnostic, message);

  if (given) {
    return given;
  }

  if (
    message.includes("`#${string}`") ||
    /Type 'string' is not assignable to type '[^']*\b(Paints?|Color)\b/.test(message)
  ) {
    return COLORS;
  }

  if (diagnostic.code === 7006 || diagnostic.code === 7031) {
    return "Give the parameter a type.";
  }

  return "Change it to the type the message names.";
};

const OWN =
  (within?: string) =>
  (name: string): boolean =>
    !/\.d\.[cm]?ts$/.test(name) &&
    !name.includes("/node_modules/") &&
    (within === undefined || name.startsWith(within));

/**
 * The program's errors in the scene's own files (not declarations or node_modules, and only under within when
 * given), as check problems.
 */
export const typeErrors = async (
  ts: Compiler,
  program: Program,
  hint?: Hint,
  within?: string,
): Promise<ReadonlyArray<Problem>> => {
  const own = (await program.getSourceFileNames()).filter(OWN(within));

  const diagnostics = [
    ...(await program.getProgramDiagnostics()),
    ...(await program.getGlobalDiagnostics()),
    ...(own.length > 0
      ? [
          ...(await program.getSyntacticDiagnostics(own)),
          ...(await program.getSemanticDiagnostics(own)),
        ]
      : []),
  ];

  return diagnostics.map((diagnostic): Problem => {
    const message = ts.flattenDiagnosticMessage(diagnostic, "\n  ");
    const at = diagnostic.startPosition;

    return {
      code: "type-error",
      severity: "error",
      key: "",
      ...(diagnostic.fileName &&
        at && {
          source: { file: diagnostic.fileName, line: at.line + 1, column: at.character + 1 },
        }),
      message: `TS${diagnostic.code}: ${message}`,
      fix: fixFor(diagnostic, message, hint),
    };
  });
};

const FALLBACK = {
  target: "ESNext",
  module: "ESNext",
  moduleResolution: "bundler",
  allowImportingTsExtensions: true,
  resolveJsonModule: true,
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  lib: ["ESNext", "DOM"],
} as const;

const isCompiler = (value: unknown): value is Compiler =>
  typeof value === "object" &&
  value !== null &&
  "API" in value &&
  typeof value.API === "function" &&
  "flattenDiagnosticMessage" in value &&
  typeof value.flattenDiagnosticMessage === "function";

/** TypeScript 7's API from the package named, as installed beside the scene. */
const load = async (file: string, name: string): Promise<Compiler | undefined> => {
  try {
    const path = resolveInstalled(`${name}/async`, file);

    if (path === undefined) {
      return undefined;
    }

    const loaded: unknown = await import(/* @vite-ignore */ pathToFileURL(path).href);

    return isCompiler(loaded) ? loaded : undefined;
  } catch {
    return undefined;
  }
};

/**
 * TypeScript 7 installed beside the scene, if any: "typescript" itself, or "@typescript/native" where "typescript"
 * stays on 6 for tools such as svelte-check.
 */
const typescriptFor = async (file: string): Promise<Compiler | undefined> =>
  (await load(file, "typescript")) ?? (await load(file, "@typescript/native"));

/** The nearest tsconfig.json in folder or above it. */
const configAbove = (folder: string): string | undefined => {
  const config = join(folder, "tsconfig.json");

  if (existsSync(config)) {
    return config;
  }

  const parent = dirname(folder);

  return parent === folder ? undefined : configAbove(parent);
};

/**
 * Type errors in a scene and the local files it imports, checked the way the project's editor would: with the
 * tsconfig.json found above the scene, or strict defaults when there is none. Undefined when TypeScript 7 is not
 * installed beside the scene.
 */
export const projectTypeProblems = async (
  file: string,
): Promise<ReadonlyArray<Problem> | undefined> => {
  const path = resolve(file);
  const ts = await typescriptFor(path);

  if (!ts) {
    return undefined;
  }

  const config = configAbove(dirname(path));
  const folder = config ? dirname(config) : dirname(path);
  const api = new ts.API({ cwd: folder });

  try {
    const project = config
      ? await api.parseConfigFile(config)
      : await api.parseJsonConfigFileContent(
          { compilerOptions: FALLBACK, files: [path] },
          { configDirectory: folder },
        );

    const program = await api.createProgram(
      [path, ...(config ? project.fileNames.filter((name) => /\.d\.[cm]?ts$/.test(name)) : [])],
      { ...project.options, noEmit: true },
      project.projectReferences && { projectReferences: project.projectReferences },
    );

    return await typeErrors(ts, program, undefined, `${folder}/`);
  } finally {
    await api.close();
  }
};
