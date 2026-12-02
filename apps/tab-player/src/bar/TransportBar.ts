import { Component, Mount, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema, Stream, Number as Num } from "effect";
import { ControlPlayer, Control, IDLE, Playback, Transport } from "../stage/playback.ts";
import { TrackPointer } from "../ui/pointer.ts";
import { clock } from "../doc/score.ts";
import { IconButton } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { ValueChip } from "./ValueChip.ts";
import { stepOf } from "../ui/keys.ts";

const Measure = Schema.Struct({ index: Schema.Finite, start: Schema.Finite, end: Schema.Finite });
type Measure = typeof Measure.Type;

export const TransportBarMessage = UiSchema.TaggedEnum({
  ChangedPlayer: { transport: Transport },
  ClickedSkipBack: {},
  ClickedPreviousBeat: {},
  ClickedPlayButton: {},
  ClickedNextBeat: {},
  PressedScrubber: { share: Schema.Finite },
  MovedOverScrubber: { share: Schema.Finite, held: Schema.Boolean },
  LeftScrubber: {},
  PressedScrubberKey: { key: Schema.String, shift: Schema.Boolean },
  AdjustedTempoChip: { value: Schema.Finite },
  ClickedLoop: {},
  ClickedClearLoop: {},
});

/** The loop button asks the page: off when looping, else the passage or the measure `measure` (from 0). */
export const TransportBarEvents = UiSchema.TaggedEnum({
  ToggledLoop: { measure: Schema.NullOr(Schema.Finite) },
  ClearedLoop: {},
});

/**
 * The top bar and everything in it that follows the player: transport, time, measure, scrubber, tempo and loop. It
 * hears the player itself, so playing re-renders the bar and not the page. The page fills the slots with its own
 * controls: the selection's, the size chip, and the settings at the end.
 */
export const TransportBar = Html.component({
  name: "TransportBar",
  props: Schema.Struct({
    measures: Schema.Array(Measure),
    /** Whether there is a passage, which the loop button loops. */
    passage: Schema.Boolean,
    /** The piece's tempo: the tempo chip shows it times the speed. */
    bpm: Schema.Finite,
  }),
  model: Schema.Struct({ transport: Transport, hover: Schema.NullOr(Schema.Finite) }),
  message: TransportBarMessage,
  events: TransportBarEvents,
  slots: [
    "lead",
    "selection",
    "vamp",
    "size",
    "practice",
    "sync",
    "view",
    "sound",
    "settings",
    "tail",
  ],
}).make({
  init: () => ({ transport: IDLE, hover: null }),
  update: {
    ChangedPlayer: ($, { transport }) => $.evolve({ transport }),
    ClickedSkipBack: ($) => $.run(ControlPlayer.make({ control: Control.Seek({ time: 0 }) })),
    ClickedPreviousBeat: ($) => $.run(ControlPlayer.make({ control: Control.Step({ by: -1 }) })),
    ClickedPlayButton: ($) => $.run(ControlPlayer.make({ control: Control.Toggle() })),
    ClickedNextBeat: ($) => $.run(ControlPlayer.make({ control: Control.Step({ by: 1 }) })),
    PressedScrubber: ($, { share }) =>
      $.run(
        ControlPlayer.make({ control: Control.Seek({ time: share * $.model.transport.duration }) }),
      ),
    MovedOverScrubber: ($, { share, held }) => {
      const time = share * $.model.transport.duration;
      const hovered = $.evolve({ hover: time });

      return held ? hovered.run(ControlPlayer.make({ control: Control.Seek({ time }) })) : hovered;
    },
    LeftScrubber: ($) => $.evolve({ hover: null }),
    PressedScrubberKey: ($, { key, shift }) => {
      const { time, duration } = $.model.transport;
      const next = Num.clamp(time + stepOf(key) * (shift ? 10 : 1), {
        minimum: 0,
        maximum: duration,
      });

      return $.run(ControlPlayer.make({ control: Control.Seek({ time: next }) }));
    },
    AdjustedTempoChip: ($, { value }) =>
      $.run(ControlPlayer.make({ control: Control.SetRate({ rate: value / $.props.bpm }) })),
    // The loop is the page's: a span of the piece, so it follows edits.
    ClickedLoop: ($) =>
      $.emit(TransportBarEvents.ToggledLoop({ measure: $.model.transport.beat?.measure ?? null })),
    ClickedClearLoop: ($) => $.emit(TransportBarEvents.ClearedLoop()),
  },
  subscriptions: () => [
    Subscription.make(
      "player",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map((transport) => TransportBarMessage.ChangedPlayer({ transport })),
      ),
    ),
  ],
  view: (h, { transport, hover }) => {
    const { time, duration, playing, rate, loop, beat } = transport;
    const { measures, passage, bpm } = h.props;
    const pct = (value: number) =>
      `${(duration > 0 ? Num.clamp(value / duration, { minimum: 0, maximum: 1 }) : 0) * 100}%`;
    const tipMeasure =
      hover === null ? undefined : (measures.findLast((m) => m.start <= hover) ?? measures[0]);
    const loopLabel = loop
      ? "Stop looping"
      : passage
        ? "Loop the passage (L)"
        : "Loop this measure (L)";

    return h.div
      .class("bar")
      .attr("role", "toolbar")
      .children(
        h.slots.lead,
        h.div.class("group").children(
          IconButton(h, {
            label: "Back to start",
            icon: "skipBack",
            onClick: TransportBarMessage.ClickedSkipBack(),
          }),
          IconButton(h, {
            label: "Previous beat (←)",
            icon: "prev",
            onClick: TransportBarMessage.ClickedPreviousBeat(),
          }),
          h.button
            .class("play")
            .attrs({
              type: "button",
              title: "Play / pause (Space)",
              "aria-label": playing ? "Pause" : "Play",
            })
            .on("click", TransportBarMessage.ClickedPlayButton())
            .children(Icon(h, playing ? "pause" : "play")),
          IconButton(h, {
            label: "Next beat (→)",
            icon: "next",
            onClick: TransportBarMessage.ClickedNextBeat(),
          }),
        ),
        h.div.class("time").children(
          h.output
            .attr("aria-label", "Time")
            .children(
              h.span.class("now").children(clock(time)),
              " ",
              h.span.class("muted").children(`/ ${clock(duration)}`),
            ),
          h.output
            .class("muted", "measure")
            .attr("aria-label", "Measure")
            .children(`m. ${beat ? beat.measure + 1 : 1} / ${measures.length}`),
        ),
        h.slots.selection,
        h.slots.vamp,
        h.div
          .class("scrub")
          .attrs({
            role: "slider",
            tabindex: "0",
            "aria-label": "Position",
            "aria-valuemin": "0",
            "aria-valuemax": String(duration),
            "aria-valuenow": String(time),
            "aria-valuetext": clock(time),
          })
          .on(
            "keydown",
            ({ key, shift }) =>
              stepOf(key) === 0
                ? undefined
                : TransportBarMessage.PressedScrubberKey({ key, shift }),
            { preventDefault: true },
          )
          .onMount(
            TrackPointer().pipe(
              Mount.map((fact) =>
                fact._tag === "Pressed"
                  ? TransportBarMessage.PressedScrubber({ share: fact.share })
                  : fact._tag === "Moved"
                    ? TransportBarMessage.MovedOverScrubber({ share: fact.share, held: fact.held })
                    : fact._tag === "Left"
                      ? TransportBarMessage.LeftScrubber()
                      : Component.noop,
              ),
            ),
          )
          .children(
            loop &&
              h.div
                .class("band")
                .attr("style", `left: ${pct(loop[0])}; width: ${pct(loop[1] - loop[0])}`),
            h.div
              .class("track")
              .children(h.div.class("elapsed").attr("style", `width: ${pct(time)}`)),
            h.div.class("head").attr("style", `left: ${pct(time)}`),
            hover !== null &&
              h.div
                .class("tip")
                .attr("style", `left: ${pct(hover)}`)
                .children(
                  clock(hover),
                  tipMeasure && h.span.class("muted").children(` m. ${tipMeasure.index + 1}`),
                ),
          ),
        ValueChip(h, {
          key: "tempo",
          props: {
            label: "Tempo",
            unit: "bpm",
            value: Math.round(bpm * rate),
            min: 30,
            max: 240,
          },
          onEmit: { Adjusted: ({ value }) => TransportBarMessage.AdjustedTempoChip({ value }) },
        }),
        h.slots.size,
        h.div.class("group").children(
          IconButton(h, {
            label: loopLabel,
            icon: "repeat",
            active: loop !== null,
            onClick: TransportBarMessage.ClickedLoop(),
          }),
          loop &&
            h.span.class("loop-range").children(
              `${clock(loop[0])}–${clock(loop[1])}`,
              IconButton(h, {
                label: "Clear loop",
                icon: "x",
                small: true,
                onClick: TransportBarMessage.ClickedClearLoop(),
              }),
            ),
        ),
        h.slots.practice,
        h.slots.sync,
        h.slots.view,
        h.slots.sound,
        h.slots.settings,
        h.slots.tail,
      );
  },
});
