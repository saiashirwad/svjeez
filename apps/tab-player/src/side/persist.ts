import { Effect, Schema } from "effect";
import { isNarrow, Sidebar } from "../app/state.ts";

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

/**
 * Keeps the sidebar for the next visit. In a narrow window it floats as a sheet that starts closed, so whether it is open
 * is not kept there: the choice made in a wide window stands. Storage that is full or off just means it isn't kept.
 */
export const keepSidebar = (side: Sidebar) =>
  Effect.gen(function* () {
    const before = isNarrow() ? yield* storedSidebar : null;

    yield* Effect.try(() =>
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(before ? { ...side, open: before.open } : side),
      ),
    );
  }).pipe(Effect.ignore);
