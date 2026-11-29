import type { BeatRange } from "@svjeez/tab";

/** One highlighter applied to some beats, or to everything. Layers stack in order, later ones winning. */
export interface Layer {
  readonly id: string;
  readonly range: BeatRange | "all";
}

/**
 * Layers after an edit that replaced the beats of `old` with `written` beats (none when the edit deleted them): later
 * layers shift, overlapping ones clamp, and ones left with no beats go.
 */
export const shiftLayers = (
  layers: ReadonlyArray<Layer>,
  old: BeatRange,
  written: number,
): ReadonlyArray<Layer> => {
  const delta = written - (old.to - old.from + 1);
  const newTo = old.from + written - 1;

  return layers.flatMap((layer): ReadonlyArray<Layer> => {
    if (layer.range === "all" || layer.range.to < old.from) {
      return [layer];
    }
    const { from: a, to: b } = layer.range;

    if (a > old.to) {
      return [{ ...layer, range: { from: a + delta, to: b + delta } }];
    }
    const from = a < old.from ? a : Math.min(a, newTo);
    const to = b > old.to ? b + delta : Math.min(b, newTo);

    return to >= from ? [{ ...layer, range: { from, to } }] : [];
  });
};
