import { required } from "./required.ts";
import { renderFrames } from "svjeez/frames";
import { scene } from "svjeez";
import { emitSvg } from "svjeez/render";
import { blip, pivot } from "./scenes/blip";

export const mark = emitSvg(
  scene({ size: [208, 208], duration: 1, title: "Blip" }, () =>
    pivot({ around: [104, 95], at: [104, 104], motion: { scale: 1.4 } }, blip({})),
  ),
);

export async function iconPng(size: number): Promise<Uint8Array> {
  const { frames } = await renderFrames(mark, {
    times: [0],
    scheme: "light",
    scale: size / 208,
  });

  return new Uint8Array(required(frames[0]).png);
}

export const png = (bytes: Uint8Array) =>
  new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/png" } });
