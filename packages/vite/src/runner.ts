import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRunnableDevEnvironment, defaultServerConditions, resolveConfig } from "vite";
import type {
  EnvironmentModuleNode,
  PluginOption,
  ResolvedConfig,
  RunnableDevEnvironment,
} from "vite";
import type { PosterOptions } from "./posters.ts";
import type { runFilm } from "./film.ts";
import type { loadTypeGpu } from "./typegpu.ts";
import type { getInlineScene, getScene, SceneImage, SceneSource } from "./scene.ts";

type FilmModule = { runFilm: typeof runFilm };
type SceneModule = { getInlineScene: typeof getInlineScene; getScene: typeof getScene };

export interface Runner {
  load(
    file: string,
    posters: boolean | PosterOptions,
    /** The prefix for an inline scene that exports none of its own. */
    inlinePrefix?: string,
  ): Promise<{ image: SceneImage; dependencies: Array<string> }>;
  invalidate(file: string): void;
  close(): Promise<void>;
}

const SCENE = fileURLToPath(new URL("./scene", import.meta.url));
const RUN_FILM = fileURLToPath(new URL("./film", import.meta.url));
const TYPEGPU = fileURLToPath(new URL("./typegpu", import.meta.url));

/** What unplugin-typegpu's Vite entry exports: a function that makes the plugin. */
type MakePlugin = () => PluginOption;

const isMaker = (value: unknown): value is MakePlugin => typeof value === "function";

/**
 * unplugin-typegpu's Vite plugin, as the app at `root` has it installed beside typegpu, which compiles the `"use gpu"`
 * functions of a scene's <Shader>; none in an app without them.
 */
const typegpu = async (root: string): Promise<Array<PluginOption>> => {
  const require = createRequire(join(root, "package.json"));

  const found = (name: string) => {
    try {
      return require.resolve(name);
    } catch {
      return undefined;
    }
  };

  const entry = found("typegpu") && found("unplugin-typegpu/vite");

  if (!entry) {
    return [];
  }

  const loaded: unknown = await import(/* @vite-ignore */ pathToFileURL(entry).href);

  if (typeof loaded !== "object" || loaded === null || !("default" in loaded)) {
    throw new TypeError(`${entry} does not export a plugin factory`);
  }
  const maker = loaded.default;
  if (isMaker(maker)) {
    return [maker()];
  }
  if (typeof maker === "object" && maker !== null && "default" in maker && isMaker(maker.default)) {
    return [maker.default()];
  }
  throw new TypeError(`${entry} does not export a plugin factory`);
};

/** A file that imports `@svjeez/dom/vite` is a film: `runFilm` loads it through its own project's Vite config. */
const FILM = /\bfrom\s*["']@svjeez\/dom\/vite["']/;

interface Filmed {
  readonly scene: Promise<{ svg: string; files: ReadonlyArray<string> }>;
  files?: ReadonlyArray<string>;
}

/** Films by file, shared by every environment's runner: a film is slow, so the client and the server get one. */
const films = new Map<string, Filmed>();

/**
 * `load` imports `@svjeez/dom/vite` through the plugin's own runner: this plugin may itself have been loaded by a module
 * runner (an Astro config that compiles the workspace's sources) that is closed by the time a film is imported.
 */
const film = (
  file: string,
  app: ResolvedConfig,
  load: () => Promise<FilmModule>,
): Filmed["scene"] => {
  const known = films.get(file);

  if (known) {
    return known.scene;
  }

  const { conditions = [], externalConditions = [] } = app.environments.ssr?.resolve ?? {};
  const custom = conditions.filter((condition) => !defaultServerConditions.includes(condition));

  const entry: Filmed = {
    scene: load()
      .catch((error: unknown) => {
        throw new Error(
          `${file} imports @svjeez/dom/vite, so it is a film, but @svjeez/dom did not load (is it installed?): ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        );
      })
      .then(({ runFilm }) =>
        runFilm(file, {
          config: {
            logLevel: app.logLevel,
            ssr: {
              resolve: {
                conditions,
                externalConditions: [...new Set([...externalConditions, ...custom])],
              },
            },
          },
        }),
      )
      .then((made) => ((entry.files = made.files), made)),
  };

  films.set(file, entry);
  entry.scene.catch(() => films.delete(file));

  return entry.scene;
};

const files = (
  node: EnvironmentModuleNode,
  found = new Set(node.file ? [node.file] : []),
): Set<string> => {
  for (const imported of node.importedModules) {
    if (!imported.file || found.has(imported.file)) {
      continue;
    }
    found.add(imported.file);
    files(imported, found);
  }

  return found;
};

export const createRunner = (app: ResolvedConfig): Runner => {
  let environment: RunnableDevEnvironment | undefined;

  const ready = (async () => {
    const { conditions, externalConditions, noExternal, external } =
      app.environments.ssr?.resolve ?? {};

    const config = await resolveConfig(
      {
        configFile: false,
        plugins: await typegpu(app.root),
        envDir: false,
        root: app.root,
        cacheDir: app.cacheDir,
        customLogger: app.logger,
        resolve: { alias: app.resolve.alias },
        oxc: { jsx: { runtime: "automatic", importSource: "svjeez" } },
        environments: {
          svjeez: {
            consumer: "server",
            resolve: {
              conditions,
              externalConditions,
              noExternal: noExternal === true ? undefined : noExternal,
              external:
                external === true ? true : [...(external ?? []), "@svjeez/dom", "@svjeez/dom/vite"],
            },
          },
        },
      },
      "serve",
    );

    environment = createRunnableDevEnvironment("svjeez", config, {
      hot: false,
      runnerOptions: { hmr: { logger: false } },
    });
    await environment.init();
    await environment.runner
      .import<{ loadTypeGpu: typeof loadTypeGpu }>(TYPEGPU)
      .then(({ loadTypeGpu }) => loadTypeGpu(app.root, { transform: false }));

    return environment;
  })();

  return {
    async load(file, posters, inlinePrefix) {
      const { runner, moduleGraph } = await ready;

      if (FILM.test(await readFile(file, "utf8"))) {
        if (inlinePrefix !== undefined) {
          throw new Error(
            `${file} is a film, whose markup is made by a browser and can't take a prefix, so it can't be imported with ?svjeez&inline. Import it with ?svjeez.`,
          );
        }

        const [{ getScene }, made] = await Promise.all([
          runner.import<SceneModule>(SCENE),
          film(file, app, () => runner.import<FilmModule>(RUN_FILM)),
        ]);

        return { image: getScene(made.svg, { posters }), dependencies: [...made.files] };
      }

      const [{ getInlineScene, getScene }, scene] = await Promise.all([
        runner.import<SceneModule>(SCENE),
        runner.import<{ default: SceneSource; prefix?: string }>(file),
      ]);

      const [node] = moduleGraph.getModulesByFile(file) ?? [];

      return {
        image:
          inlinePrefix === undefined
            ? getScene(scene.default, { posters })
            : getInlineScene(scene.default, file, {
                posters,
                prefix: scene.prefix ?? inlinePrefix,
              }),
        dependencies: node ? [...files(node)] : [file],
      };
    },
    invalidate(file) {
      for (const [key, { files }] of films) {
        if (key === file || files?.includes(file)) {
          films.delete(key);
        }
      }

      if (!environment) {
        return;
      }
      const { moduleGraph, runner } = environment;

      for (const node of moduleGraph.getModulesByFile(file) ?? []) {
        moduleGraph.invalidateModule(node);
      }
      const stale = [...(runner.evaluatedModules.getModulesByFile(file) ?? [])];

      for (let node = stale.pop(); node; node = stale.pop()) {
        if (!node.evaluated) {
          continue;
        }
        runner.evaluatedModules.invalidateModule(node);

        for (const id of node.importers) {
          const importer = runner.evaluatedModules.getModuleById(id);

          if (importer) {
            stale.push(importer);
          }
        }
      }
    },
    close: async () => (await ready).close(),
  };
};
