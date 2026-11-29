import nodeModule from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { cantCompile, provideTypeGpu } from "./author/typegpu";

export interface LoadTypeGpuOptions {
  /**
   * Also make this runtime compile `"use gpu"` functions in the modules it imports next, with unplugin-typegpu's Bun
   * plugin or Node hook. Leave it off where a bundler's own plugin does that, as in `@svjeez/vite`. On by default.
   */
  readonly transform?: boolean;
  /**
   * The source files Bun's plugin compiles, as one regular expression on the path. It answers for every file it matches, and
   * Bun runs one plugin per file, so narrow it to the modules with `"use gpu"` when a later preload must see the rest.
   * Defaults to every source file outside `node_modules`.
   */
  readonly include?: RegExp;
}

/** What unplugin-typegpu exports for a build tool: a function that makes the plugin, from the options it takes. */
type TypeGpuPlugin = (options?: { readonly include?: RegExp }) => object;

const SOURCE = /^(?!.*\/node_modules\/).*\.[cm]?[jt]sx?$/;

const isPlugin = (loaded: unknown): loaded is TypeGpuPlugin => typeof loaded === "function";

interface Runtime {
  readonly Symbol: SymbolConstructor;
  readonly Bun?: { plugin(plugin: ReturnType<TypeGpuPlugin>): void };
}

const runtime: Runtime = globalThis;

const installed = new Set<string>();

/** The path of `name` as a project at `from` (a directory) would import it, or undefined when it is not installed. */
const found = (name: string, from: string): string | undefined => {
  try {
    return nodeModule.createRequire(join(from, "package.json")).resolve(name);
  } catch {
    return undefined;
  }
};

/** What unplugin-typegpu makes for `kind`, as the project at `from` has it installed; undefined without the package. */
const typegpuPlugin = async (
  kind: "bun" | "node",
  from: string,
): Promise<TypeGpuPlugin | undefined> => {
  const entry = found(`unplugin-typegpu/${kind}`, from);

  if (!entry) {
    return undefined;
  }

  const module: unknown = await import(/* @vite-ignore */ pathToFileURL(entry).href);

  if (typeof module !== "object" || module === null || !("default" in module)) {
    throw new Error("unplugin-typegpu has no default export.");
  }
  const loaded = module.default;

  if (isPlugin(loaded)) {
    return loaded;
  }
  if (
    typeof loaded === "object" &&
    loaded !== null &&
    "default" in loaded &&
    isPlugin(loaded.default)
  ) {
    return loaded.default;
  }
  throw new Error("unplugin-typegpu does not export a plugin factory.");
};

const install = async (from: string, include: RegExp): Promise<void> => {
  const { Bun: bun } = runtime;
  const kind = bun ? "bun" : "node";

  if (!bun && !("registerHooks" in nodeModule)) {
    return cantCompile({
      why: `Node ${process.version} can't compile "use gpu" functions: unplugin-typegpu needs module.registerHooks, from Node 22.15.`,
      fix: "Run the scene on Node 22.15 or later, or under Bun.",
    });
  }

  const make = await typegpuPlugin(kind, from).catch((error: unknown) => {
    cantCompile({
      why: `unplugin-typegpu did not load, so "use gpu" functions are not compiled: ${(error instanceof Error ? error.message : String(error)).split("\n")[0]}`,
      fix: "Run the scene with the svjeez package from npm (npx svjeez), or with @svjeez/vite, where unplugin-typegpu loads from node_modules.",
    });
  });

  if (!make || installed.has(kind)) {
    return;
  }
  installed.add(kind);

  if (!bun) {
    make();

    return;
  }

  bun.plugin(make({ include }));
};

/**
 * Loads the TypeGPU that the project at `from` has installed and gives it to svjeez, so `shader()` can turn its
 * function into WGSL, once the scene's modules are loaded by a runtime that compiles `"use gpu"`. Does nothing, and
 * resolves false, in a project without typegpu: its scenes without a `shader()` need none.
 *
 * The transform is installed for modules imported after this call. Bun runs one plugin per file, the first that answers,
 * so a bunfig preload that handles every source file must come after one that loads TypeGPU.
 */
export const loadTypeGpu = async (
  from: string,
  { transform = true, include = SOURCE }: LoadTypeGpuOptions = {},
): Promise<boolean> => {
  const entry = found("typegpu", from);

  if (!entry) {
    return false;
  }

  if (transform) {
    await install(from, include);
  }

  return import(/* @vite-ignore */ pathToFileURL(entry).href).then(
    (module: Parameters<typeof provideTypeGpu>[0]) => (provideTypeGpu(module), true),
    () => false,
  );
};
