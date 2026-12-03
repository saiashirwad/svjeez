import { Command, UiSchema } from "@effect/ui";
import type { PlayerState, TabPlayer } from "@svjeez/tab/page";
import { Context, Effect, Layer, Option, PubSub, Schema, Stream } from "effect";
import { TabPlayerMessage } from "../app/state.ts";

const Span = Schema.Tuple([Schema.Finite, Schema.Finite]);

/** The player's state as the page shows it: plain data, so it can live in a Model. */
export const Transport = Schema.Struct({
  time: Schema.Finite,
  duration: Schema.Finite,
  playing: Schema.Boolean,
  rate: Schema.Finite,
  loop: Schema.NullOr(Span),
  beat: Schema.NullOr(
    Schema.Struct({ index: Schema.Finite, measure: Schema.Finite, line: Schema.Finite }),
  ),
});
export type Transport = typeof Transport.Type;

export const IDLE: Transport = {
  time: 0,
  duration: 0,
  playing: false,
  rate: 1,
  loop: null,
  beat: null,
};

const noop = () => {};

/** What can be asked of the player. `LoopFromHere` and `LoopToHere` set one end of the loop at the cursor. */
export const Control = UiSchema.TaggedEnum({
  Play: {},
  Toggle: {},
  Pause: {},
  Seek: { time: Schema.Finite },
  PlayFrom: { time: Schema.Finite },
  Step: { by: Schema.Finite },
  SetRate: { rate: Schema.Finite },
  SetLoop: { loop: Schema.NullOr(Span) },
  LoopFromHere: {},
  LoopToHere: {},
});
export type Control = typeof Control.Type;

const apply = (player: TabPlayer, control: Control) => {
  const { state } = player;

  switch (control._tag) {
    case "Play":
      return player.play();
    case "Toggle":
      return player.toggle();
    case "Pause":
      return player.pause();
    case "Seek":
      return player.seek(control.time);
    case "PlayFrom":
      player.seek(control.time);

      return player.play();
    case "Step":
      return player.step(control.by);
    case "SetRate":
      return player.setRate(control.rate);
    case "SetLoop":
      return player.setLoop(control.loop ?? undefined);
    case "LoopFromHere":
      return player.setLoop([state.time, state.loop?.[1] ?? state.duration]);
    case "LoopToHere":
      return player.setLoop([state.loop?.[0] ?? 0, state.time]);
  }
};

/**
 * The live player. It isn't data, so it lives here rather than in a Model: the tab's mount attaches the player it built,
 * Commands drive it with `control`, and `changes` streams its state to whoever shows it.
 */
export class Playback extends Context.Service<
  Playback,
  {
    /** Makes `player` the one the page drives and hears. */
    readonly attach: (player: TabPlayer) => Effect.Effect<void>;
    /** Lets go of `player`, if it is still the one attached. */
    readonly detach: (player: TabPlayer) => Effect.Effect<void>;
    readonly control: (control: Control) => Effect.Effect<void>;
    /** The state now, then every change. */
    readonly changes: Stream.Stream<Transport>;
  }
>()("tab-player/Playback") {
  static readonly layer = Layer.effect(
    Playback,
    Effect.gen(function* () {
      const states = yield* PubSub.sliding<Transport>(16);
      let player: TabPlayer | undefined;
      let latest = IDLE;
      let stop = noop;
      const publish = (state: PlayerState) => {
        latest = {
          time: state.time,
          duration: state.duration,
          playing: state.playing,
          rate: state.rate,
          loop: state.loop ? [state.loop[0], state.loop[1]] : null,
          beat: state.beat
            ? { index: state.beat.index, measure: state.beat.measure, line: state.beat.line }
            : null,
        };
        PubSub.publishUnsafe(states, latest);
      };

      return Playback.of({
        attach: (next) =>
          Effect.sync(() => {
            stop();
            player = next;
            const unsubscribe = next.subscribe(publish);
            stop = () => {
              unsubscribe();
            };
            publish(next.state);
          }),
        detach: (gone) =>
          Effect.sync(() => {
            if (player === gone) {
              stop();
              stop = noop;
              player = undefined;
            }
          }),
        control: (control) =>
          Effect.sync(() => {
            if (player) {
              apply(player, control);
            }
          }),
        changes: Stream.suspend(() =>
          Stream.concat(Stream.succeed(latest), Stream.fromPubSub(states)),
        ),
      });
    }),
  );
}

/** Drives the player. It reports nothing: the player's state comes back through `Playback.changes`. */
export class ControlPlayer extends Command.Service<ControlPlayer>()("playback/ControlPlayer", {
  args: { control: Control },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const playback = yield* Playback;

      return ({ control }) => playback.control(control);
    }),
  );
}

/** Reads the beat the cursor is on and asks to vamp on its chord. */
export class VampAtCursor extends Command.Service<VampAtCursor>()("playback/VampAtCursor", {
  args: {},
  success: TabPlayerMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const playback = yield* Playback;

      return () =>
        Stream.runHead(playback.changes).pipe(
          Effect.map((head) =>
            TabPlayerMessage.ClickedChord({ beat: Option.getOrUndefined(head)?.beat?.index ?? 0 }),
          ),
        );
    }),
  );
}

/** `Playback` and the Commands that drive it, sharing one player. */
export const PlaybackLive = Layer.provideMerge(
  Layer.mergeAll(ControlPlayer.layer, VampAtCursor.layer),
  Playback.layer,
);
