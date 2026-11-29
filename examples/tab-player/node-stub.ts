// `svjeez/render` also exports Node-only checks and a TypeGPU loader that import these modules. A browser never
// calls them, so the page gets inert stand-ins instead of Vite's throwing ones.
const unavailable = (): never => {
  throw new Error("Not available in the browser.");
};

export default { createRequire: unavailable };
export const createRequire = unavailable;
export const existsSync = (): boolean => false;
export const join = (...parts: ReadonlyArray<string>): string => parts.join("/");
export const resolve = join;
export const dirname = (path: string): string => path.slice(0, path.lastIndexOf("/"));
export const basename = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
export const pathToFileURL = unavailable;
export const fileURLToPath = unavailable;
