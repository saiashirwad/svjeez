import { Component, Mount, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema, Stream, Number as Num } from "effect";
import { ControlPlayer, Control, IDLE, Playback, Transport } from "../stage/playback.ts";
import { TrackPointer } from "../ui/pointer.ts";
import { BASE_BPM, clock } from "../doc/score.ts";
import { IconButton } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { ValueChip } from "./ValueChip.ts";
import { stepOf } from "../ui/keys.ts";

const Span = Schema.Tuple([Schema.Number, Schema.Number]);

const Measure = Schema.Struct({ index: Schema.Number, start: Schema.Number, end: Schema.Number });
type Measure = typeof Measure.Type;

export const TransportBarMessage = UiSchema.TaggedEnum({
  ChangedPlayer: { transport: Transport },
  ClickedSkipBack: {},
  ClickedPreviousBeat: {},
  ClickedPlayButton: {},
  ClickedNextBeat: {},
  PressedScrubber: { share: Schema.Number },
  MovedOverScrubber: { share: Schema.Number, held: Schema.Boolean },
  LeftScrubber: {},
  PressedScrubberKey: { key: Schema.String, shift: Schema.Boolean },
  AdjustedTempoChip: { value: Schema.Number },
  ClickedLoop: {},
  ClickedClearLoop: {},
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
    /** The selection's span in seconds, for the loop button, when there is a selection. */
    selection: Schema.NullOr(Span),
  }),
  model: Schema.Struct({ transport: Transport, hover: Schema.NullOr(Schema.Number) }),
  message: TransportBarMessage,
  slots: ["selection", "size", "settings"],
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
      $.run(ControlPlayer.make({ control: Control.SetRate({ rate: value / BASE_BPM }) })),
    ClickedLoop: ($) => {
      const { loop, beat } = $.model.transport;
      const measure = $.props.measures.find((m) => m.index === beat?.measure);
      const whole: readonly [number, number] | undefined = measure && [measure.start, measure.end];
      // On again, it stops; otherwise it loops the selection, or else the measure under the cursor.
      const span = loop ? null : ($.props.selection ?? whole);

      return span === undefined
        ? $.model
        : $.run(ControlPlayer.make({ control: Control.SetLoop({ loop: span }) }));
    },
    ClickedClearLoop: ($) =>
      $.run(ControlPlayer.make({ control: Control.SetLoop({ loop: null }) })),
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
    const { measures, selection } = h.props;
    const pct = (value: number) =>
      `${(duration > 0 ? Num.clamp(value / duration, { minimum: 0, maximum: 1 }) : 0) * 100}%`;
    const tipMeasure =
      hover === null ? undefined : (measures.findLast((m) => m.start <= hover) ?? measures[0]);
    const loopLabel = loop
      ? "Stop looping"
      : selection
        ? "Loop the selection (L)"
        : "Loop this measure (L)";

    return h.div
      .class("bar")
      .attr("role", "toolbar")
      .children(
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
        h.span.class("divider"),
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
            h.div.class("track").children(
              h.div.class("elapsed").attr("style", `width: ${pct(time)}`),
              measures.map((measure) =>
                h.i.key(String(measure.index)).attr("style", `left: ${pct(measure.start)}`),
              ),
            ),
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
            value: Math.round(BASE_BPM * rate),
            min: 30,
            max: 240,
          },
          onEmit: { Adjusted: ({ value }) => TransportBarMessage.AdjustedTempoChip({ value }) },
        }),
        h.slots.size,
        h.span.class("divider"),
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
        h.slots.settings,
      );
  },
});
