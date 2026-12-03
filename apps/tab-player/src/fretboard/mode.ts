import { Command, UiSchema } from "@effect/ui";
import { Context, Effect, Layer, PubSub, Schema, Stream } from "effect";
import { MODES, Mode } from "./dots.ts";

const STORAGE_KEY = "tab-player.fretboard";

/** The neck's mode, and the mode it comes back to when it is switched on again. */
export const FretboardState = Schema.Struct({ mode: Mode, last: Mode });
export type FretboardState = typeof FretboardState.Type;

export const FretboardChange = UiSchema.TaggedEnum({
  Set: { mode: Mode },
  /** Off, or back on in the mode it was last in. */
  Toggle: {},
  /** The next mode in the selector's order, Off included. */
  Cycle: {},
});
export type FretboardChange = typeof FretboardChange.Type;

export const INITIAL: FretboardState = { mode: "off", last: "chord" };

/** The state after a change; `last` follows every mode but Off. */
export const changed = (state: FretboardState, change: FretboardChange): FretboardState => {
  const mode =
    change._tag === "Set"
      ? change.mode
      : change._tag === "Toggle"
        ? state.mode === "off"
          ? state.last
          : "off"
        : (MODES[(MODES.findIndex((entry) => entry.mode === state.mode) + 1) % MODES.length]
            ?.mode ?? "off");

  return { mode, last: mode === "off" ? state.last : mode };
};

/**
 * The neck's mode, shared by the sidebar's toggle and the neck at the top of the page, and kept between visits. Like `Playback`, it is
 * live state that isn't in any Model: `changes` streams it to whoever shows it.
 */
export class Fretboard extends Context.Service<
  Fretboard,
  {
    readonly change: (change: FretboardChange) => Effect.Effect<void>;
    /** The state now, then every change. */
    readonly changes: Stream.Stream<FretboardState>;
  }
>()("tab-player/Fretboard") {
  static readonly layer = Layer.sync(Fretboard, () => {
    const states = Effect.runSync(PubSub.sliding<FretboardState>(16));
    let latest = INITIAL;

    try {
      const text = localStorage.getItem(STORAGE_KEY);
      latest = text === null ? INITIAL : Schema.decodeUnknownSync(FretboardState)(JSON.parse(text));
    } catch {
      latest = INITIAL;
    }

    return Fretboard.of({
      change: (change) =>
        Effect.sync(() => {
          latest = changed(latest, change);
          PubSub.publishUnsafe(states, latest);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(latest));
          } catch {
            // Storage full or off: the neck still works for this visit.
          }
        }),
      changes: Stream.suspend(() =>
        Stream.concat(Stream.succeed(latest), Stream.fromPubSub(states)),
      ),
    });
  });
}

/** Changes the neck's mode. It reports nothing: the state comes back through `Fretboard.changes`. */
export class ChangeFretboard extends Command.Service<ChangeFretboard>()(
  "fretboard/ChangeFretboard",
  {
    args: { change: FretboardChange },
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const fretboard = yield* Fretboard;

      return ({ change }) => fretboard.change(change);
    }),
  );
}

/** The service and the Command that drives it. */
export const FretboardLive = Layer.provideMerge(ChangeFretboard.layer, Fretboard.layer);
