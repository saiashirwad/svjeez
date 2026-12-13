import { Query } from "@effect/ui";
import { Effect, Schema } from "effect";
import { HighlightLayer } from "../doc/layers.ts";
import { buildLoomScore } from "../doc/loom.ts";
import type { LoomScore } from "../doc/loom.ts";
import { highlighters } from "../registry.ts";

/** A compiled Loom score: precomputed harmonic roles, chapters, silhouette, and exact timeline. */
export const Drawing = Schema.declare(
  (value: unknown): value is LoomScore =>
    typeof value === "object" &&
    value !== null &&
    "beats" in value &&
    "chapters" in value &&
    "timeline" in value,
);
export type Drawing = typeof Drawing.Type;

export const DrawingFailed = Schema.Struct({ message: Schema.String });

/**
 * Compiles tab text, tuning, and stacked highlight layers into a virtualizable `LoomScore`.
 * Pure and cached indefinitely so undo/redo find earlier versions instantly.
 */
export class DrawTab extends Query.Service<DrawTab>()("tab/DrawTab", {
  args: {
    score: Schema.String,
    tuning: Schema.Array(Schema.String),
    layers: Schema.Array(HighlightLayer),
  },
  success: Drawing,
  error: DrawingFailed,
  staleTime: "Infinity",
  idleTimeToLive: "30 seconds",
}) {
  static readonly layer = this.toLayer(({ score, tuning, layers }) =>
    Effect.fromResult(buildLoomScore({ score, tuning, layers, highlighters })).pipe(
      Effect.mapError(({ message }) => ({ message })),
    ),
  );
}
