import { SceneError } from "../model/scene-error";

export const readSource = async (source: string | URL): Promise<Uint8Array> => {
  if (typeof source === "string" && !/^[a-z][a-z0-9+.-]*:\/\//i.test(source)) {
    const { readFile } = await import("node:fs/promises");

    return readFile(source);
  }

  const url = typeof source === "string" ? new URL(source) : source;

  if (url.protocol === "http:" || url.protocol === "https:") {
    const response = await fetch(url);

    if (!response.ok) {
      throw new SceneError(
        `Could not load ${url}: ${response.status} ${response.statusText}`.trim(),
      );
    }

    return new Uint8Array(await response.arrayBuffer());
  }

  if (url.protocol !== "file:") {
    throw new SceneError(`Cannot load ${url}. Use an http(s) or file: URL, or a path.`);
  }
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");

  return readFile(fileURLToPath(url));
};
