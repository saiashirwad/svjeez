import { Component, Mount, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Effect, Schema, Stream, Number as Num } from "effect";
import { ControlPlayer, Control, IDLE, Playback, Transport } from "../stage/playback.ts";
import { chordText, clock } from "../doc/score.ts";
import { IconButton } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { ValueChip } from "./ValueChip.ts";
import { stepOf } from "../ui/keys.ts";
import { ScrollStrip } from "../ui/strip.ts";
import { bindings } from "../stage/bindings.ts";

const chordFit = new WeakMap<object, number>();

/**
 * The width the chord readout needs for the widest "chord → next" pair in the piece, measured once per piece, so the
 * song map beside it doesn't move as the chords change.
 */
const widestReadout = (changes: ReadonlyArray<{ chord: string }>) => {
  const known = chordFit.get(changes);

  if (known !== undefined) {
    return known;
  }
  const canvas = document.createElement("canvas").getContext("2d");
  const family = getComputedStyle(document.body).fontFamily;
  const chords = [...new Set(changes.flatMap(({ chord }) => (chord === "-" ? [] : [chord])))];
  const width = (text: string, font: string) => {
    if (!canvas) {
      return text.length * 9;
    }
    canvas.font = `${font} ${family}`;
    return canvas.measureText(text).width;
  };
  const widest = Math.max(0, ...chords.map((chord) => width(chordText(chord), "600 15px")));
  const next = Math.max(0, ...chords.map((chord) => width(`→ ${chordText(chord)}`, "400 12px")));
  const fit = Math.ceil(widest + 8 + next);

  chordFit.set(changes, fit);
  return fit;
};

/** Scrolls the chart so the measure playing shows in the middle, as it opens. */
const RevealNow = Mount.make("RevealNow", {}, (node: HTMLElement) =>
  Effect.sync(() => {
    const now = node.querySelector<HTMLElement>(".now");

    if (now) {
      node.scrollTop = now.offsetTop - node.clientHeight / 2 + now.offsetHeight / 2;
    }
  }).pipe(Effect.as(Component.noop)),
);

const Measure = Schema.Struct({ index: Schema.Finite, start: Schema.Finite, end: Schema.Finite });
type Measure = typeof Measure.Type;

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
  ClickedMapChord: { measure: Schema.Finite, mark: Schema.Finite },
  ToggledChart: {},
  ClosedChart: {},
  PressedChartCell: { measure: Schema.Finite },
  EnteredChartCell: { measure: Schema.Finite },
  ReleasedChart: {},
});

/**
 * The loop button asks the page: off when looping, else the passage or the measure `measure` (from 0). A chord on
 * the song map or the chart asks it to vamp on the `mark`th chord written in measure `measure`; a drag across the
 * chart, to select measures `from` to `to` in the score.
 */
export const TransportBarEvents = UiSchema.TaggedEnum({
  ToggledLoop: { measure: Schema.NullOr(Schema.Finite) },
  ClearedLoop: {},
  PickedChord: { measure: Schema.Finite, mark: Schema.Finite },
  SelectedMeasures: { from: Schema.Finite, to: Schema.Finite },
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
    /**
     * Per measure, the chords written in it, in order: each with where it starts, as a share of the measure (0 at
     * the bar line, 0.5 halfway). A measure with none carries the chord before on.
     */
    harmony: Schema.Array(Schema.Array(Schema.Struct({ at: Schema.Finite, chord: Schema.String }))),
    /** Every chord symbol written, by the beat (from 0) it is written at, in order; "-" ends the chord before. */
    changes: Schema.Array(Schema.Struct({ beat: Schema.Finite, chord: Schema.String })),
    /** The passage's measures (from 0), first and last, which the chart shows selected; null with none. */
    selected: Schema.NullOr(Schema.Struct({ from: Schema.Finite, to: Schema.Finite })),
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
    /** Whether the whole chord chart is open under the bar, and the measures a drag across it has covered. */
    chart: Schema.Boolean,
    drag: Schema.NullOr(Schema.Struct({ from: Schema.Finite, to: Schema.Finite })),
  }),
  message: TransportBarMessage,
  events: TransportBarEvents,
  slots: ["lead", "selection", "vamp", "practice", "sync", "view", "sound", "settings", "tail"],
}).make({
  init: () => ({ transport: IDLE, hover: null, resume: 0, chart: false, drag: null }),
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
    ClickedMapChord: ($, { measure, mark }) =>
      $.emit(TransportBarEvents.PickedChord({ measure, mark })),
    ToggledChart: ($) => $.evolve({ chart: !$.model.chart, drag: null }),
    ClosedChart: ($) => $.evolve({ chart: false, drag: null }),
    PressedChartCell: ($, { measure }) => $.evolve({ drag: { from: measure, to: measure } }),
    EnteredChartCell: ($, { measure }) =>
      $.model.drag ? $.evolve({ drag: { ...$.model.drag, to: measure } }) : $,
    // Letting go selects the measures the drag covered in the score; a press let go where it started also goes there.
    // The chart stays open, showing the selection.
    ReleasedChart: ($) => {
      const { drag } = $.model;

      if (!drag) {
        return $;
      }
      const selected = $.evolve({ drag: null }).emit(
        TransportBarEvents.SelectedMeasures({
          from: Math.min(drag.from, drag.to),
          to: Math.max(drag.from, drag.to),
        }),
      );
      const start = $.props.measures[drag.from]?.start;

      return drag.from !== drag.to || start === undefined
        ? selected
        : selected
            .evolve({ resume: $.model.resume + 1 })
            .run(ControlPlayer.make({ control: Control.Seek({ time: start }) }));
    },
  },
  subscriptions: ({ model }) => [
    // G opens and closes the chart, outside a field; Esc closes it. A drag ends wherever the pointer is let go.
    HtmlSubscription.onDocument(
      "keydown",
      ({ key, shift, ctrl, meta, alt, editable }) =>
        key === bindings.keys.chart && !shift && !ctrl && !meta && !alt && !editable
          ? TransportBarMessage.ToggledChart()
          : key === "Escape" && model.chart
            ? TransportBarMessage.ClosedChart()
            : undefined,
      // Heard first and taken, so Esc closes only the chart: the selection it shows stays.
      { preventDefault: true, capture: true },
    ),
    model.drag !== null &&
      HtmlSubscription.onDocument("pointerup", () => TransportBarMessage.ReleasedChart()),
    Subscription.make(
      "player",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map((transport) => TransportBarMessage.ChangedPlayer({ transport })),
      ),
    ),
  ],
  view: (h, { transport, hover, resume, chart, drag }) => {
    const { time, duration, playing, rate, loop, beat } = transport;
    const { measures, harmony, changes, selected, passage, bpm } = h.props;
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
    // The song map's segments are spans of one chord: a new one starts wherever a different chord is written, mid-measure
    // too, and runs on across measures until the next. `measure` and `mark` say where its chord is written.
    const spans: Array<{
      start: number;
      end: number;
      chord: string | null;
      measure: number;
      mark: number;
      last: number;
    }> = [];

    for (const measure of measures) {
      const length = measure.end - measure.start;
      const open = spans.at(-1);

      if (open) {
        open.end = measure.end;
        open.last = measure.index;
      } else {
        spans.push({
          start: measure.start,
          end: measure.end,
          chord: null,
          measure: measure.index,
          mark: 0,
          last: measure.index,
        });
      }
      for (const [mark, { at, chord }] of (harmony[measure.index] ?? []).entries()) {
        const span = spans.at(-1);
        const start = measure.start + at * length;

        if (!span || chord === span.chord) {
          continue;
        }
        if (start <= span.start) {
          Object.assign(span, { chord, measure: measure.index, mark });
        } else {
          span.end = start;
          span.last = start <= measure.start ? measure.index - 1 : measure.index;
          spans.push({
            start,
            end: measure.end,
            chord,
            measure: measure.index,
            mark,
            last: measure.index,
          });
        }
      }
    }
    const playingSpan = Math.max(
      0,
      spans.findLastIndex((span) => span.start <= time),
    );
    const tipChord = hover && spans.findLast((span) => span.start <= hover.time)?.chord;
    const loopLabel = loop
      ? "Stop looping"
      : passage
        ? "Loop the passage (L)"
        : "Loop this measure (L)";

    return h.div
      .class("bar")
      .attr("role", "toolbar")
      .children(
        // The bar keeps the sidebar and the selection on the left, and on the right practice and sound, then the view
        // and editing. The player is the footer, fixed along the bottom of the window: transport and chord, the song
        // map between, then tempo, loop and the whole chart.
        h.div.class("zone").children(h.slots.lead, h.slots.selection, h.slots.vamp),
        h.div
          .class("zone", "right")
          .children(
            h.slots.practice,
            h.slots.sound,
            h.slots.sync,
            h.span.class("divider"),
            h.div.class("group").children(h.slots.view, h.slots.settings),
            h.slots.tail,
          ),
        h.div.class("bar-map").children(
          h.div.class("zone").children(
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
                h.span
                  .class("muted")
                  .children(`/ ${String(measures.length).padStart(digits, "0")}`),
              ),
            // The chord in effect, large, and the next one after it.
            h.div
              .class("now-chord", playing && "playing")
              .attrs({ "aria-label": "Chord", style: `width: ${widestReadout(changes)}px` })
              .children(
                now && h.b.children(chordText(now)),
                next && h.span.class("muted").children(`→ ${chordText(next)}`),
              ),
          ),
          // The song map: a segment per span of one chord, as wide as it is long but never narrower than its label.
          // Played spans are shaded, the one playing filled as far as it has played, and the loop outlined. When the
          // spans don't fit, the strip scrolls and keeps the one playing in the middle.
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
              ScrollStrip({ current: playingSpan, playing, time, resume }).pipe(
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
                  spans.map((span, index) => {
                    const { start, end, chord } = span;
                    const text = chord === null ? "" : chordText(chord);
                    const length = end - start;
                    const share = (at: number) =>
                      length > 0 ? Num.clamp((at - start) / length, { minimum: 0, maximum: 1 }) : 0;
                    const looped = loop !== null && loop[0] < end && loop[1] > start;
                    const where =
                      span.measure === span.last
                        ? `m. ${span.measure + 1}`
                        : `m. ${span.measure + 1}–${span.last + 1}`;

                    return h.div
                      .key(String(start))
                      .class(
                        "map-seg",
                        index < playingSpan ? "past" : index === playingSpan ? "now" : "next",
                        looped && "looped",
                        looped && loop[0] >= start && "loop-start",
                        looped && loop[1] <= end && "loop-end",
                      )
                      .attrs({
                        "data-start": String(start),
                        "data-end": String(end),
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
                              title: `Vamp on ${text} (${where})`,
                            })
                            .on(
                              "click",
                              TransportBarMessage.ClickedMapChord({
                                measure: span.measure,
                                mark: span.mark,
                              }),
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
          h.div.class("zone").children(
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
          ),
          IconButton(h, {
            label: `Show the whole chart (${bindings.hints.chart})`,
            icon: "chevronDown",
            active: chart,
            onClick: TransportBarMessage.ToggledChart(),
          }),
          chart && [
            h.div.class("scrim").on("click", TransportBarMessage.ClosedChart()),
            // The whole chart, as a lead sheet: a bar per measure, numbered, with every chord written in it. A click
            // selects the measure in the score and goes there, a drag selects the measures it covers, and a chord's
            // name vamps on it.
            h.div
              .class("panel", "chart-panel")
              .attrs({ role: "dialog", "aria-label": "The whole chart" })
              .onMount(RevealNow())
              .children(
                h.div.class("chart-grid").children(
                  measures.map((measure) => {
                    const marks = harmony[measure.index] ?? [];
                    const length = measure.end - measure.start;
                    // While dragging, the cells dragged over show selected; otherwise the score's selection.
                    const [first, last] = drag
                      ? [Math.min(drag.from, drag.to), Math.max(drag.from, drag.to)]
                      : selected
                        ? [selected.from, selected.to]
                        : [-1, -1];
                    const looped =
                      loop !== null && measure.start < loop[1] && measure.end > loop[0];

                    return h.div
                      .key(String(measure.index))
                      .class(
                        "chart-cell",
                        measure.index < current ? "past" : measure.index === current && "now",
                        measure.index >= first && measure.index <= last && "selected",
                        looped && "looped",
                        looped && measure.start <= loop[0] && "loop-start",
                        looped && measure.end >= loop[1] && "loop-end",
                      )
                      .on("pointerdown", ({ button }) =>
                        button === 0
                          ? TransportBarMessage.PressedChartCell({ measure: measure.index })
                          : undefined,
                      )
                      .on("mouseenter", () =>
                        TransportBarMessage.EnteredChartCell({ measure: measure.index }),
                      )
                      .children(
                        h.span.class("chart-num").children(String(measure.index + 1)),
                        // The measure split as a Real Book bar is: a part per chord, as wide as it lasts. Before the
                        // first chord (or with none), the chord before carries on: "%".
                        h.div.class("chart-parts").children(
                          [
                            ...(marks[0] === undefined || marks[0].at > 0
                              ? [{ at: 0, chord: null, mark: -1 }]
                              : []),
                            ...marks.map(({ at, chord }, mark) => ({ at, chord, mark })),
                          ].map(({ at, chord, mark }, i, parts) => {
                            const until = parts[i + 1]?.at ?? 1;
                            const sounding =
                              measure.index === current &&
                              time >= measure.start + at * length &&
                              time < measure.start + until * length;

                            return h.div
                              .key(String(mark))
                              .class("chart-part", sounding && "now")
                              .attr("style", `flex-grow: ${until - at}`)
                              .children(
                                chord === null
                                  ? h.span.class("chart-same").children("%")
                                  : h.button
                                      .class("chart-chord")
                                      .attrs({
                                        type: "button",
                                        title: `Vamp on ${chordText(chord)}`,
                                      })
                                      // The press is the chord's own, not the cell's: it vamps, and doesn't seek.
                                      .on("pointerdown", () => undefined)
                                      .on(
                                        "click",
                                        TransportBarMessage.ClickedMapChord({
                                          measure: measure.index,
                                          mark,
                                        }),
                                      )
                                      .children(chordText(chord)),
                              );
                          }),
                        ),
                      );
                  }),
                ),
              ),
          ],
        ),
      );
  },
});
