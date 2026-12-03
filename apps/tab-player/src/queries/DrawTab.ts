import { Query } from "@effect/ui";
import { layer, within } from "@svjeez/tab";
import { Effect, Schema } from "effect";
import { HighlightLayer } from "../doc/layers.ts";
import { Look } from "../doc/look.ts";
import { highlighters } from "../registry.ts";
import { render } from "../doc/render.ts";
import type { Rendered } from "../doc/render.ts";

/** A drawing: rows that draw their SVG when asked, and the timeline. Nothing reads it as data: it goes from the query to the mount. */
export const Drawing = Schema.declare(
  (value: unknown): value is Rendered =>
    typeof value === "object" && value !== null && "rows" in value && "timeline" in value,
);
export type Drawing = typeof Drawing.Type;

export const DrawingFailed = Schema.Struct({ message: Schema.String });

/**
 * The tab drawn for a score, a tuning, a size, a tempo, a width, a look and highlight layers: its rows and the timeline that
 * lines up with them. A row draws its SVG when the stage first shows it. Drawing is pure, so a drawing never goes
 * stale, and undo finds the last one still cached.
 */
export class DrawTab extends Query.Service<DrawTab>()("tab/DrawTab", {
  args: {
    score: Schema.String,
    tuning: Schema.Array(Schema.String),
    size: Schema.Finite,
    bpm: Schema.Finite,
    width: Schema.Finite,
    look: Look,
    layers: Schema.Array(HighlightLayer),
    /** Spread the measures across the width. */
    fill: Schema.Boolean,
    /** The number of the first measure, from 0, for a stretch of a piece drawn on its own. */
    firstMeasure: Schema.Int,
    /** Pixels kept under each line's bottom string, before the rhythm, for marks the page sets there. */
    roomBelow: Schema.Int,
    /** Pixels kept above each line's top string, under the chord symbols, for marks the page sets there. */
    roomAbove: Schema.Int,
  },
  success: Drawing,
  error: DrawingFailed,
  staleTime: "Infinity",
  idleTimeToLive: "30 seconds",
}) {
  static readonly layer = this.toLayer(
    ({ score, tuning, size, bpm, width, look, layers, fill, firstMeasure, roomBelow, roomAbove }) =>
      render({
        score,
        tuning,
        size,
        bpm,
        width,
        look,
        fill,
        firstMeasure,
        roomBelow,
        roomAbove,
        // Each layer is a highlighter, over everything or within a range; later layers win field by field.
        notes:
          layers.length === 0
            ? undefined
            : layer(
                ...layers.map(({ id, range }) => {
                  const notes = highlighters.find((h) => h.id === id)?.notes;

                  return notes && (range === "all" ? notes : within(range, notes));
                }),
              ),
      }).pipe(Effect.mapError(({ message }) => ({ message }))),
  );
}
