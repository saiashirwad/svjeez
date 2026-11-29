import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { Effect, FileSystem } from "effect";
import { typeErrors } from "svjeez/type-errors";
import type { Hint } from "svjeez/type-errors";
import tsc from "../.build/tsc.bin" with { type: "file" };
import { assets } from "./assets";
import type { Assets } from "./assets";

const cacheRoot = (): string =>
  join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "svjeez", "bin");

/** Where unpacked() puts the native tsc: in lib/, where it finds its lib.*.d.ts. */
const TSC = join("lib", process.platform === "win32" ? "tsc.exe" : "tsc");

/**
 * Writes files and the native tsc under dir, whole: into a sibling first, then renamed in, so a reader never sees
 * half of them.
 */
const unpack = Effect.fn("unpack")(function* (
  dir: string,
  files: Readonly<Record<string, string>>,
) {
  const fs = yield* FileSystem.FileSystem;
  const staging = `${dir}.${process.pid}.tmp`;

  yield* fs.remove(staging, { recursive: true, force: true });

  for (const [path, text] of Object.entries(files)) {
    yield* fs.makeDirectory(dirname(join(staging, path)), { recursive: true });
    yield* fs.writeFileString(join(staging, path), text);
  }

  yield* fs.makeDirectory(dirname(join(staging, TSC)), { recursive: true });
  yield* fs.writeFile(join(staging, TSC), yield* fs.readFile(tsc), { mode: 0o755 });

  yield* fs.makeDirectory(dirname(dir), { recursive: true });
  yield* fs.rename(staging, dir).pipe(
    Effect.catch((error) =>
      Effect.gen(function* () {
        yield* fs.remove(staging, { recursive: true, force: true });

        // Another process renamed its copy in first, and that copy is as good as this one.
        if (!(yield* fs.exists(dir))) {
          return yield* Effect.fail(error);
        }
      }),
    ),
  );
});

const prefixed = (
  prefix: string,
  files: Readonly<Record<string, string>>,
): Record<string, string> =>
  Object.fromEntries(Object.entries(files).map(([path, text]) => [`${prefix}/${path}`, text]));

/** The cache folder holding types/, and lib/ with tsc in it, for this build of the binary, unpacked on first use. */
export const unpacked = Effect.fn("unpacked")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const given = yield* Effect.promise(assets);
  const dir = join(cacheRoot(), given.hash);

  if (!(yield* fs.exists(join(dir, "types")))) {
    yield* unpack(dir, {
      ...prefixed("types", given.types),
      ...prefixed("lib", given.libs),
      ...prefixed("node_modules", given.node),
    });
  }

  return { dir, assets: given } as const;
});

/** The paths that send each module a scene can import to its declaration file under types/. */
export const pathsFor = (given: Assets, types: string): Record<string, [string]> =>
  Object.fromEntries(
    Object.entries(given.specifiers).map(([specifier, path]) => [specifier, [join(types, path)]]),
  );

/** The compiler options a scene is checked with: strict, without noUncheckedIndexedAccess's noise for scene code. */
export const COMPILER_OPTIONS = {
  target: "ESNext",
  module: "ESNext",
  moduleResolution: "bundler",
  allowImportingTsExtensions: true,
  resolveJsonModule: true,
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  lib: ["ESNext", "DOM"],
  types: ["node"],
} as const;

const hint =
  (carried: ReadonlyArray<string>): Hint =>
  (diagnostic) =>
    diagnostic.code === 2307
      ? `The svjeez binary carries ${carried.join(", ")}; any other package needs a node_modules beside the scene.`
      : undefined;

let typescript: Promise<Parameters<typeof typeErrors>[0]> | undefined;

/** Type errors in a scene file and the local files it imports, as check problems. */
export const typeProblems = Effect.fn("typeProblems")(function* (file: string) {
  const ts = yield* Effect.promise(() => (typescript ??= import("typescript/async")));
  const { dir, assets: given } = yield* unpacked();
  const path = resolve(file);

  return yield* Effect.acquireUseRelease(
    Effect.sync(() => new ts.API({ tsserverPath: join(dir, TSC), cwd: dirname(path) })),
    (api) =>
      Effect.promise(async () => {
        const { options } = await api.parseJsonConfigFileContent(
          {
            compilerOptions: {
              ...COMPILER_OPTIONS,
              paths: pathsFor(given, join(dir, "types")),
              typeRoots: [join(dir, "node_modules", "@types")],
            },
            files: [path],
          },
          { configDirectory: dirname(path) },
        );

        const program = await api.createProgram([path], options);

        const carried = Object.keys(given.specifiers).filter(
          (name) => name === "svjeez" || /^@svjeez\/[^/]+$/.test(name),
        );

        return await typeErrors(ts, program, hint(carried));
      }),
    (api) => Effect.promise(() => api.close()),
  );
});

const forward = (folder: string, path: string): string =>
  `./${relative(folder, path).split("\\").join("/")}`;

/** A tsconfig.json for a folder of scenes, pointing at the types init copies into folder/.svjeez. */
export const tsconfigFor = (given: Assets, folder: string, home: string) => ({
  compilerOptions: {
    ...COMPILER_OPTIONS,
    typeRoots: [forward(folder, join(home, "node_modules", "@types"))],
    paths: Object.fromEntries(
      Object.entries(pathsFor(given, join(home, "types"))).map(([specifier, [path]]) => [
        specifier,
        [forward(folder, path)],
      ]),
    ),
  },
  include: ["**/*.ts"],
  exclude: [".svjeez", "node_modules"],
});
