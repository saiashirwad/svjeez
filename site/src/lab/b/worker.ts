import { emitSvg } from "svjeez/render";
import { gzipSize } from "../util";
import build from "./scene";
import type { Feel } from "./scene";

self.onmessage = async ({ data }: MessageEvent<{ id: number; feel: Feel }>) => {
  const t0 = performance.now();

  try {
    const svg = emitSvg(build(data.feel));
    const gzip = await gzipSize(svg);

    self.postMessage({
      id: data.id,
      ok: true,
      svg,
      gzip,
      ms: Math.round(performance.now() - t0),
    });
  } catch (error) {
    self.postMessage({
      id: data.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      ms: Math.round(performance.now() - t0),
    });
  }
};
