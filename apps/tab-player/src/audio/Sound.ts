import { Command } from "@effect/ui";
import { Context, Effect, Layer, Schema, Stream } from "effect";
import { Playback } from "../stage/playback.ts";
import { createEngine } from "./engine.ts";
import { SoundSettings } from "../../model/sound.ts";
import type { Song } from "./song.ts";

const STORAGE_KEY = "tab-player.sound";

/**
 * The page's sound. The audio graph is live, so it lives here and not in the Model: it follows `Playback`'s clock, and
 * is told what to play (`load`) and how it is mixed (`configure`).
 */
export class Sound extends Context.Service<
  Sound,
  {
    /** Plays this tab from here on. */
    readonly load: (song: Song | undefined) => Effect.Effect<void>;
    readonly configure: (settings: SoundSettings) => Effect.Effect<void>;
  }
>()("tab-player/Sound") {
  static readonly layer = Layer.effect(
    Sound,
    Effect.gen(function* () {
      const playback = yield* Playback;
      const engine = createEngine();
      yield* Effect.addFinalizer(() => Effect.sync(engine.dispose));
      yield* Stream.runForEach(playback.changes, (transport) =>
        Effect.sync(() => engine.sync(transport)),
      ).pipe(Effect.forkScoped);

      return Sound.of({
        load: (song) => Effect.sync(() => engine.load(song)),
        configure: (settings) => Effect.sync(() => engine.configure(settings)),
      });
    }),
  );
}

/** The mix the page was left with, when there is one. */
export const storedSound = Effect.sync(() => localStorage.getItem(STORAGE_KEY)).pipe(
  Effect.flatMap((text) =>
    text === null
      ? Effect.succeed(null)
      : Schema.decodeEffect(Schema.fromJsonString(SoundSettings))(text),
  ),
  Effect.orElseSucceed(() => null),
);

/** Applies the mix and keeps it for next time. */
export class ApplySound extends Command.Service<ApplySound>()("sound/ApplySound", {
  args: { sound: SoundSettings },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const sound = yield* Sound;

      return ({ sound: settings }) =>
        sound
          .configure(settings)
          .pipe(
            Effect.andThen(
              Effect.try(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))).pipe(
                Effect.ignore,
              ),
            ),
          );
    }),
  );
}

/** `Sound` over the player's clock, with the Command that applies the mix. */
export const SoundLive = Layer.provideMerge(ApplySound.layer, Sound.layer);
