import { Command, Component } from "@effect/ui";
import { Effect, Schema } from "effect";

/**
 * Hands a lead sheet to the library (`Product`, local pages only), which makes the score and opens it: the page
 * listens for this event the way it does for dropped files. The agent's command is acknowledged first, as the page
 * then moves to the new score.
 */
export const AnnounceNewScore = Command.make(
  "AnnounceNewScore",
  { args: { title: Schema.String, text: Schema.String } },
  (detail) =>
    Effect.as(
      Effect.sync(() =>
        document.dispatchEvent(new CustomEvent("tab-player:new-from-changes", { detail })),
      ),
      Component.noop,
    ),
);
