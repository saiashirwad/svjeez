import { emitSvg } from "svjeez/render";
import { build } from "./scene";
import type { Frame } from "./scene";

interface Reply {
  readonly id: number;
  readonly ok: boolean;
  readonly svg?: string;
  readonly bytes?: number;
  readonly message?: string;
  readonly ms: number;
}

self.onmessage = ({ data }: MessageEvent<{ id: number; frame: Frame }>) => {
  const started = performance.now();
  let reply: Reply;

  try {
    const svg = emitSvg(build(data.frame));

    reply = {
      id: data.id,
      ok: true,
      svg,
      bytes: new TextEncoder().encode(svg).byteLength,
      ms: performance.now() - started,
    };
  } catch (error) {
    reply = {
      id: data.id,
      ok: false,
      message: error instanceof Error ? error.message : String(error),
      ms: performance.now() - started,
    };
  }

  self.postMessage(reply);
};
