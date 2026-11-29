import { Query } from "@effect/ui";
import { layer, within } from "@svjeez/tab";
import type { Timeline } from "@svjeez/tab";
import { Effect, Schema } from "effect";
import { HighlightLayer } from "../doc/layers.ts";
import { Look } from "../doc/look.ts";
import { highlighterOf } from "../registry.ts";
import { render } from "../doc/render.ts";

const isTimeline = (value: unknown): value is Timeline =>
  typeof value === "object" && value !== null && "beats" in value && "measures" in value;

/** A tab timeline. It holds no functions, but nothing reads it as data: it goes from the drawing to the mount. */
export const TimelineSchema = Schema.declare(isTimeline);

export const Drawing = Schema.Struct({ svg: Schema.String, timeline: TimelineSchema });
export type Drawing = typeof Drawing.Type;

export const DrawingFailed = Schema.Struct({ message: Schema.String });

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Each layer is a highlighter, over everything or within a range; later layers win field by field. */
const notesOf = (layers: ReadonlyArray<HighlightLayer>) =>
  layers.length === 0
    ? undefined
    : layer(
        ...layers.map(({ id, range }) => {
          const notes = highlighterOf(id)?.notes;

          return notes && (range === "all" ? notes : within(range, notes));
        }),
      );

/**
 * The tab drawn for a score, a tuning, a size, a width, a look and highlight layers: the SVG and the timeline that
 * lines up with it. Drawing is pure, so a drawing never goes stale, and undo finds the last one still cached.
 */
export class DrawTab extends Query.Service<DrawTab>()("tab/DrawTab", {
  args: {
    score: Schema.String,
    tuning: Schema.Array(Schema.String),
    size: Schema.Number,
    width: Schema.Number,
    look: Look,
    layers: Schema.Array(HighlightLayer),
  },
  success: Drawing,
  error: DrawingFailed,
  staleTime: "Infinity",
  idleTimeToLive: "30 seconds",
}) {
  static readonly layer = this.toLayer(({ score, tuning, size, width, look, layers }) =>
    Effect.tryPromise({
      try: () => render({ score, tuning, size, width, look, notes: notesOf(layers) }),
      catch: (error) => ({ message: messageOf(error) }),
    }),
  );
}
