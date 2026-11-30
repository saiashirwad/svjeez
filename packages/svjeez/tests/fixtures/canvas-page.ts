// Browser side of canvas.test.ts: draws a list with drawCanvas and gives back the PNG.
import { drawCanvas, preload } from "svjeez/canvas";
import type { DrawList } from "svjeez/render";

const draw = async (list: DrawList): Promise<{ png: string; balanced: boolean }> => {
  await preload(list);
  const canvas = new OffscreenCanvas(Math.ceil(list.size[0]), Math.ceil(list.size[1]));
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    throw new Error("No 2D context.");
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 0.999;
  const before = ctx.getTransform().toString();

  drawCanvas(ctx, list);
  const balanced = ctx.getTransform().toString() === before && ctx.globalAlpha === 0.999;
  const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());

  return { png: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")), balanced };
};

declare global {
  /** Set by this page once it loads. */
  var drawn: (list: DrawList) => Promise<{ png: string; balanced: boolean }>;
}

globalThis.drawn = draw;
