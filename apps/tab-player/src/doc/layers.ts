import { Schema } from "effect";

/** A run of beats, first to last, counted from 0. */
export const BeatRange = Schema.Struct({ from: Schema.Int, to: Schema.Int });
export type BeatRange = typeof BeatRange.Type;

/** One highlighter applied to some beats, or to everything. Layers stack in order, later ones winning. */
export const HighlightLayer = Schema.Struct({
  id: Schema.String,
  range: Schema.Union([BeatRange, Schema.Literal("all")]),
});
export type HighlightLayer = typeof HighlightLayer.Type;
