import { budget, vectorTexture } from "@svjeez/gpu";
import type { TextureStats, VectorTexture, VectorTextureOptions, View } from "@svjeez/gpu";
import type { Scene } from "svjeez";
import type { TgpuRoot } from "typegpu";

export const options: VectorTextureOptions = { kind: "tile", tile: [2, 2], repeat: "x" };

// @ts-expect-error a tile needs its world size
export const sizeless: VectorTextureOptions = { kind: "tile" };

export const frame = async (root: TgpuRoot, scene: Scene, view: View): Promise<TextureStats> => {
  const texture: VectorTexture = await vectorTexture(root, scene, { kind: "panel", fallback: 256 });
  const stats = texture.update(view);
  budget([texture], { ms: 8 });
  texture.destroy();

  return stats;
};
