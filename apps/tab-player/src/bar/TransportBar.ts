import { Mount, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema, Stream, Number as Num } from "effect";
import { ControlPlayer, Control, IDLE, Playback, Transport } from "../stage/playback.ts";
import { clock } from "../doc/score.ts";
import { IconButton } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { ValueChip } from "./ValueChip.ts";
import { stepOf } from "../ui/keys.ts";
import { ScrollStrip } from "../ui/strip.ts";

const Measure = Schema.Struct({ index: Schema.Finite, start: Schema.Finite, end: Schema.Finite });
type Measure = typeof Measure.Type;

/** A chord symbol as text: △ for maj, ♭ and ♯ for b and #. No other part of a symbol has a b. */
const chordText = (symbol: string) =>
  symbol.replace("maj", "△").replaceAll("b", "♭").replaceAll("#", "♯");

export const TransportBarMessage = UiSchema.TaggedEnum({
  ChangedPlayer: { transport: Transport },
  ClickedSkipBack: {},
  ClickedPlayButton: {},
  PressedMap: { time: Schema.Finite },
  MovedOverMap: { time: Schema.Finite, x: Schema.Finite, held: Schema.Boolean },
  LeftMap: {},
  PressedScrubberKey: { key: Schema.String, shift: Schema.Boolean },
  AdjustedTempoChip: { value: Schema.Finite },
  ClickedLoop: {},
  ClickedClearLoop: {},
  ClickedMapChord: { measure: Schema.Finite },
});

/**
 * The loop button asks the page: off when looping, else the passage or the measure `measure` (from 0). A chord on
 * the song map asks it to vamp on the chord written in measure `measure`.
 */
export const TransportBarEvents = UiSchema.TaggedEnum({
  ToggledLoop: { measure: Schema.NullOr(Schema.Finite) },
  ClearedLoop: {},
  PickedChord: { measure: Schema.Finite },
});

/**
 * The top bar and everything in it that follows the player: transport, time, measure, scrubber, tempo and loop. It
 * hears the player itself, so playing re-renders the bar and not the page. The page fills the slots with its own
 * controls: the selection's, practice and sound, and the view and editing at the end.
 */
export const TransportBar = Html.component({
  name: "TransportBar",
  props: Schema.Struct({
    measures: Schema.Array(Measure),
    /** Per measure, the chord written at its start, or null where the chord before carries on. */
    chords: Schema.Array(Schema.NullOr(Schema.String)),
    /** Every chord symbol written, by the beat (from 0) it is written at, in order; "-" ends the chord before. */
    changes: Schema.Array(Schema.Struct({ beat: Schema.Finite, chord: Schema.String })),
    /** Whether there is a passage, which the loop button loops. */
    passage: Schema.Boolean,
    /** The piece's tempo: the tempo chip shows it times the speed. */
    bpm: Schema.Finite,
  }),
  model: Schema.Struct({
    transport: Transport,
    /** Where the pointer is over the song map: the time there, and its x on the page for the tip. */
    hover: Schema.NullOr(Schema.Struct({ time: Schema.Finite, x: Schema.Finite })),
    /** Counts seeks and clicks from the bar, each of which sets the song map following playback again. */
    resume: Schema.Finite,
  }),
  message: TransportBarMessage,
  events: TransportBarEvents,
  slots: ["lead", "selection", "vamp", "practice", "sync", "view", "sound", "settings", "tail"],
}).make({
  init: () => ({ transport: IDLE, hover: null, resume: 0 }),
  update: {
    ChangedPlayer: ($, { transport }) => $.evolve({ transport }),
    ClickedSkipBack: ($) =>
      $.evolve({ resume: $.model.resume + 1 }).run(
        ControlPlayer.make({ control: Control.Seek({ time: 0 }) }),
      ),
    ClickedPlayButton: ($) => $.run(ControlPlayer.make({ control: Control.Toggle() })),
    PressedMap: ($, { time }) =>
      $.evolve({ resume: $.model.resume + 1 }).run(
        ControlPlayer.make({ control: Control.Seek({ time }) }),
      ),
    MovedOverMap: ($, { time, x, held }) => {
      const hovered = $.evolve({ hover: { time, x } });

      return held ? hovered.run(ControlPlayer.make({ control: Control.Seek({ time }) })) : hovered;
    },
    LeftMap: ($) => $.evolve({ hover: null }),
    PressedScrubberKey: ($, { key, shift }) => {
      const { time, duration } = $.model.transport;
      const next = Num.clamp(time + stepOf(key) * (shift ? 10 : 1), {
        minimum: 0,
        maximum: duration,
      });

      return $.evolve({ resume: $.model.resume + 1 }).run(
        ControlPlayer.make({ control: Control.Seek({ time: next }) }),
      );
    },
    AdjustedTempoChip: ($, { value }) =>
      $.run(ControlPlayer.make({ control: Control.SetRate({ rate: value / $.props.bpm }) })),
    // The loop is the page's: a span of the piece, so it follows edits.
    ClickedLoop: ($) =>
      $.emit(TransportBarEvents.ToggledLoop({ measure: $.model.transport.beat?.measure ?? null })),
    ClickedClearLoop: ($) => $.emit(TransportBarEvents.ClearedLoop()),
    ClickedMapChord: ($, { measure }) => $.emit(TransportBarEvents.PickedChord({ measure })),
  },
  subscriptions: () => [
    Subscription.make(
      "player",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map((transport) => TransportBarMessage.ChangedPlayer({ transport })),
      ),
    ),
  ],
  view: (h, { transport, hover, resume }) => {
    const { time, duration, playing, rate, loop, beat } = transport;
    const { measures, chords, changes, passage, bpm } = h.props;
    const current = beat?.measure ?? 0;
    // The measure readout keeps its width: "08 / 09", "008 / 120".
    const digits = Math.max(2, String(measures.length).length);
    // The chord in effect is the last written at or before the beat; "-" means none. The next is the next different one.
    const at = changes.findLastIndex((change) => change.beat <= (beat?.index ?? 0));
    const now = changes[at]?.chord === "-" ? undefined : changes[at]?.chord;
    const next = changes
      .slice(at + 1)
      .find((change) => change.chord !== "-" && change.chord !== now)?.chord;
    const tipMeasure =
      hover === null ? undefined : (measures.findLast((m) => m.start <= hover.time) ?? measures[0]);
    // Measures under one chord make one segment: a new segment starts where a different chord is written.
    const runs: Array<{ first: Measure; last: Measure; chord: string | null }> = [];

    for (const measure of measures) {
      const chord = chords[measure.index] ?? null;
      const run = runs.at(-1);

      if (run && (chord === null || chord === run.chord)) {
        run.last = measure;
      } else {
        runs.push({ first: measure, last: measure, chord });
      }
    }
    const playingRun = runs.find((run) => run.first.index <= current && current <= run.last.index);
    const tipChord =
      tipMeasure && runs.findLast((run) => run.first.index <= tipMeasure.index)?.chord;
    const loopLabel = loop
      ? "Stop looping"
      : passage
        ? "Loop the passage (L)"
        : "Loop this measure (L)";

    return h.div
      .class("bar")
      .attr("role", "toolbar")
      .children(
        // Three zones: playing and where you are on the left, the song map in the middle, and on the right the
        // tempo, practice and sound, then the view and editing.
        h.div.class("zone").children(
          h.slots.lead,
          h.div.class("group").children(
            IconButton(h, {
              label: "Back to start",
              icon: "skipBack",
              onClick: TransportBarMessage.ClickedSkipBack(),
            }),
            h.button
              .class("play")
              .attrs({
                type: "button",
                title: "Play / pause (Space). ← → step a beat",
                "aria-label": playing ? "Pause" : "Play",
              })
              .on("click", TransportBarMessage.ClickedPlayButton())
              .children(Icon(h, playing ? "pause" : "play")),
          ),
          // Where you are, in the piece's own terms: the measure. The song map's tip gives the time.
          h.output
            .class("time")
            .attr("aria-label", "Measure")
            .children(
              h.span.class("now").children(String(current + 1).padStart(digits, "0")),
              h.span.class("muted").children(`/ ${String(measures.length).padStart(digits, "0")}`),
            ),
          // The chord in effect, large, and the next one after it.
          h.div
            .class("now-chord", playing && "playing")
            .attr("aria-label", "Chord")
            .children(
              now && h.b.children(chordText(now)),
              next && h.span.class("muted").children(`→ ${chordText(next)}`),
            ),
          h.slots.selection,
          h.slots.vamp,
        ),
        // The song map: a segment per run of measures under one chord, as wide as it is long but never narrower than
        // its label. Played runs are shaded, the one playing filled as far as it has played, and the loop outlined.
        // When the runs don't fit, the strip scrolls and keeps the one playing in the middle.
        h.div
          .class("map")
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
            ScrollStrip({ current: playingRun?.first.index ?? 0, playing, time, resume }).pipe(
              Mount.map((fact) =>
                fact._tag === "Pressed"
                  ? TransportBarMessage.PressedMap({ time: fact.time })
                  : fact._tag === "Moved"
                    ? TransportBarMessage.MovedOverMap({
                        time: fact.time,
                        x: fact.x,
                        held: fact.held,
                      })
                    : TransportBarMessage.LeftMap(),
              ),
            ),
          )
          .children(
            h.div.class("map-scroll").children(
              h.div.class("map-track").children(
                runs.map(({ first, last, chord }) => {
                  const text = chord === null ? "" : chordText(chord);
                  const length = last.end - first.start;
                  const share = (at: number) =>
                    length > 0
                      ? Num.clamp((at - first.start) / length, { minimum: 0, maximum: 1 })
                      : 0;
                  const looped = loop !== null && loop[0] < last.end && loop[1] > first.start;
                  const span =
                    first === last
                      ? `m. ${first.index + 1}`
                      : `m. ${first.index + 1}–${last.index + 1}`;

                  return h.div
                    .key(String(first.index))
                    .class(
                      "map-seg",
                      last.index < current ? "past" : first.index <= current ? "now" : "next",
                      looped && "looped",
                      looped && loop[0] >= first.start && "loop-start",
                      looped && loop[1] <= last.end && "loop-end",
                    )
                    .attrs({
                      "data-start": String(first.start),
                      "data-end": String(last.end),
                      style: [
                        `flex-grow: ${length}`,
                        `--played: ${share(time) * 100}%`,
                        loop && `--loop-from: ${share(loop[0]) * 100}%`,
                        loop && `--loop-to: ${(1 - share(loop[1])) * 100}%`,
                      ]
                        .filter(Boolean)
                        .join("; "),
                    })
                    .children(
                      chord !== null &&
                        h.button
                          .class("map-chord")
                          .attrs({
                            type: "button",
                            tabindex: "-1",
                            title: `Vamp on ${text} (${span})`,
                          })
                          .on(
                            "click",
                            TransportBarMessage.ClickedMapChord({ measure: first.index }),
                          )
                          .children(text),
                    );
                }),
              ),
            ),
            hover !== null &&
              h.div
                .class("tip")
                .attr("style", `left: ${hover.x}px`)
                .children(
                  clock(hover.time),
                  tipChord && ` ${chordText(tipChord)}`,
                  tipMeasure && h.span.class("muted").children(` m. ${tipMeasure.index + 1}`),
                ),
          ),
        h.div.class("zone", "right").children(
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
          h.slots.sound,
          h.slots.sync,
          h.span.class("divider"),
          h.div.class("group").children(h.slots.view, h.slots.settings),
          h.slots.tail,
        ),
      );
  },
});
