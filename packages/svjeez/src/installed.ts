import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

/** The package a specifier names: "@scope/name/sub" is "@scope/name", "name/sub" is "name". */
const packageOf = (specifier: string): string =>
  specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");

const inNodeModules = (name: string, from: string): boolean => {
  const dir = dirname(from);

  return (
    existsSync(join(dir, "node_modules", name, "package.json")) ||
    (dirname(dir) !== dir && inNodeModules(name, dir))
  );
};

/**
 * The file `specifier` resolves to from the file `from`, or undefined when no node_modules above `from` has its package.
 * Looking on disk first matters under Bun: with no node_modules in reach, its resolver installs a missing package from
 * the registry, at whatever version is latest there, instead of failing.
 */
export const resolveInstalled = (specifier: string, from: string): string | undefined => {
  // Yarn Plug'n'Play has no node_modules, and its resolver never installs anything.
  if (process.versions.pnp === undefined && !inNodeModules(packageOf(specifier), from)) {
    return undefined;
  }

  try {
    return createRequire(from).resolve(specifier);
  } catch {
    return undefined;
  }
};
