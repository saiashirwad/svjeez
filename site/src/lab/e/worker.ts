import { gzipSize } from "../util";
import { emitSvg } from "svjeez/render";
import { build } from "./build";
import type { Genome } from "./genome";

export type CompileResult =
  | { readonly ok: true; readonly svg: string; readonly ms: number; readonly gzip: number }
  | { readonly ok: false; readonly error: { readonly message: string } };

self.onmessage = async ({ data }: MessageEvent<{ id: number; genome: Genome }>) => {
  const started = performance.now();

  try {
    const svg = emitSvg(build(data.genome));
    const result: CompileResult = {
      ok: true,
      svg,
      ms: performance.now() - started,
      gzip: await gzipSize(svg).catch(() => new TextEncoder().encode(svg).byteLength),
    };

    self.postMessage({ id: data.id, ...result });
  } catch (error) {
    const result: CompileResult = {
      ok: false,
      error: { message: error instanceof Error ? error.message : String(error) },
    };

    self.postMessage({ id: data.id, ...result });
  }
};
