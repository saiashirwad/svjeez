import { Schema } from "effect";

/** A run of beats, first to last, counted from 0. */
export const BeatRange = Schema.Struct({ from: Schema.Number, to: Schema.Number });
export type BeatRange = typeof BeatRange.Type;

/** One highlighter applied to some beats, or to everything. Layers stack in order, later ones winning. */
export const HighlightLayer = Schema.Struct({
  id: Schema.String,
  range: Schema.Union([BeatRange, Schema.Literal("all")]),
});
export type HighlightLayer = typeof HighlightLayer.Type;

/**
 * Layers after an edit that replaced the beats of `old` with `written` beats (none when the edit deleted them): later
 * layers shift, overlapping ones clamp, and ones left with no beats go.
 */
export const shiftLayers = (
  layers: ReadonlyArray<HighlightLayer>,
  old: BeatRange,
  written: number,
): ReadonlyArray<HighlightLayer> => {
  const delta = written - (old.to - old.from + 1);
  const newTo = old.from + written - 1;

  return layers.flatMap((layer): ReadonlyArray<HighlightLayer> => {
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
