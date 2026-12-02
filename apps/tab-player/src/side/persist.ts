import { Effect, Schema } from "effect";
import { Sidebar } from "../app/state.ts";

const STORAGE_KEY = "tab-player.sidebar";

/** The sidebar as the page left it: open or folded, how wide, and its tab; null on a first visit or when it doesn't read. */
export const storedSidebar = Effect.sync(() => localStorage.getItem(STORAGE_KEY)).pipe(
  Effect.flatMap((text) =>
    text === null
      ? Effect.succeed(null)
      : Schema.decodeEffect(Schema.fromJsonString(Sidebar))(text),
  ),
  Effect.orElseSucceed(() => null),
);

/** Keeps the sidebar for the next visit. Storage that is full or off just means it isn't kept. */
export const keepSidebar = (side: Sidebar) =>
  Effect.try(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(side))).pipe(Effect.ignore);
