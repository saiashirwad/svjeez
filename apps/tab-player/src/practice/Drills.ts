import { Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import { Effect, Schema, Stream } from "effect";
import { Drill } from "../../model/passage.ts";
import { Span as Passage } from "../../model/piece.ts";
import { SoundSettings } from "../../model/sound.ts";
import { SendMessage } from "../connection/Connection.ts";
import { Control, ControlPlayer, Playback } from "../stage/playback.ts";
import { bindings } from "../stage/bindings.ts";
import { FocusSelect, IconButton } from "../ui/IconButton.ts";
import { bpmAfter, draftAt, parseRamp, Ramp, rampLabel, wrapped } from "./ramp.ts";
import "./practice.css";

const Span = Schema.Tuple([Schema.Finite, Schema.Finite]);

/** Where a drill loops now, as the page works it out: seconds (none for the whole piece), and how to say it. */
export const Place = Schema.Struct({
  id: Schema.String,
  loop: Schema.NullOr(Span),
  label: Schema.String,
  /** Its measures were deleted. */
  gone: Schema.Boolean,
});
export type Place = typeof Place.Type;

/** The ramp running: what it is, which pass the player is on, and the tempo it last set. */
const Active = Schema.Struct({
  name: Schema.String,
  loop: Span,
  ramp: Ramp,
  /** Loop passes completed. */
  passes: Schema.Finite,
  bpm: Schema.Finite,
  /** The player has had the ramp's loop since it began: until then a different loop is just the page catching up. */
  seen: Schema.Boolean,
  /** The player has played since it began: from then on, stopping ends the ramp. */
  started: Schema.Boolean,
  /** Where the cursor was at the last change, to tell a wrap from a seek. */
  time: Schema.Finite,
});

const Field = Schema.Literals(["start", "step", "every", "max"]);

const DrillsMessage = UiSchema.TaggedEnum({
  ChangedPlayer: {
    time: Schema.Finite,
    playing: Schema.Boolean,
    loop: Schema.NullOr(Span),
    rate: Schema.Finite,
  },
  RequestedOpen: {},
  RequestedClose: {},
  PressedDrillKey: {},
  TypedName: { text: Schema.String },
  ToggledRamp: {},
  TypedRamp: { field: Field, text: Schema.String },
  ClickedSave: {},
  ClickedResume: { id: Schema.String },
  StartedRename: { id: Schema.String },
  TypedRename: { text: Schema.String },
  CancelledRename: {},
  CommittedRename: {},
  ClickedDelete: { id: Schema.String },
  EndedRamp: {},
});

const DrillsEvents = UiSchema.TaggedEnum({ Applied: { sound: SoundSettings } });

const DrillsDef = Html.component({
  name: "Drills",
  props: Schema.Struct({
    drills: Schema.Array(Drill),
    /** Where each drill loops now, by id. */
    places: Schema.Array(Place),
    /** What a new drill loops: the passage, or the whole piece. */
    passage: Schema.NullOr(Passage),
    passageLabel: Schema.String,
    /** The piece's tempo: a drill's bpm over it is the player's speed. */
    bpm: Schema.Finite,
    /** What the page plays now: a new drill keeps it, and resuming one hands its mix back. */
    sound: SoundSettings,
    /** Whether the Practice tab is on view: the panel's key (P) opens it only then, and else the page shows the tab first. */
    shown: Schema.Boolean,
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    rate: Schema.Finite,
    playing: Schema.Boolean,
    name: Schema.String,
    rampOn: Schema.Boolean,
    draft: Schema.Struct({
      start: Schema.String,
      step: Schema.String,
      every: Schema.String,
      max: Schema.String,
    }),
    renaming: Schema.NullOr(Schema.Struct({ id: Schema.String, text: Schema.String })),
    active: Schema.NullOr(Active),
  }),
  message: DrillsMessage,
  events: DrillsEvents,
});

const near = (a: readonly [number, number], b: readonly [number, number]) =>
  Math.abs(a[0] - b[0]) < 1e-3 && Math.abs(a[1] - b[1]) < 1e-3;

/**
 * Drills on the piece, kept by the server: a passage to loop, a tempo (fixed, or a ramp) and a mix. Opening the panel
 * (P) offers to drill the passage, from 70% of the tempo now up to it. Resuming one with a ramp starts it: each pass
 * of the loop the player completes raises the tempo by a step until the maximum, and the chip shows where it is.
 * Stopping the player, changing the loop or Esc ends it.
 */
export const Drills = DrillsDef.make({
  init: () => ({
    open: false,
    rate: 1,
    playing: false,
    name: "",
    rampOn: true,
    draft: draftAt(100),
    renaming: null,
    active: null,
  }),
  update: {
    ChangedPlayer: ($, { time, playing, loop, rate }) => {
      const { model } = $;
      const { active } = model;

      if (!active) {
        return rate === model.rate && playing === model.playing
          ? model
          : $.evolve({ rate, playing });
      }
      const matches = loop !== null && near(loop, active.loop);
      const stopped = active.started && !playing;

      if ((active.seen && !matches) || stopped) {
        return $.evolve({ rate, playing, active: null });
      }
      const passes =
        active.passes +
        (wrapped(
          { time: active.time, playing: model.playing, loop: active.loop },
          { time, playing, loop },
        )
          ? 1
          : 0);
      const bpm = bpmAfter(active.ramp, passes);
      const next = $.evolve({
        rate,
        playing,
        active: {
          ...active,
          passes,
          bpm,
          time,
          seen: active.seen || matches,
          started: active.started || (matches && playing),
        },
      });

      return bpm === active.bpm
        ? next
        : next.run(ControlPlayer.make({ control: Control.SetRate({ rate: bpm / $.props.bpm }) }));
    },
    // Opening offers a drill of the passage from the tempo now.
    RequestedOpen: ($) =>
      $.evolve({ open: true, draft: draftAt($.props.bpm * $.model.rate), name: "" }),
    RequestedClose: ($) => $.evolve({ open: false, renaming: null }),
    PressedDrillKey: ($) =>
      $.model.open
        ? $.evolve({ open: false, renaming: null })
        : $.evolve({ open: true, draft: draftAt($.props.bpm * $.model.rate), name: "" }),
    TypedName: ($, { text }) => $.evolve({ name: text }),
    ToggledRamp: ($) => $.evolve({ rampOn: !$.model.rampOn }),
    TypedRamp: ($, { field, text }) => $.evolve({ draft: { ...$.model.draft, [field]: text } }),
    ClickedSave: ($) => {
      const { model, props } = $;
      const ramp = model.rampOn ? parseRamp(model.draft) : undefined;

      if (model.rampOn && !ramp) {
        return model;
      }
      const drill: Drill = {
        id: crypto.randomUUID(),
        span: props.passage,
        name: model.name.trim() || props.passageLabel,
        tempo: ramp
          ? { _tag: "Ramp", ...ramp }
          : { _tag: "Fixed", bpm: Math.round(props.bpm * model.rate) },
        mix: props.sound,
        created: Date.now(),
      };

      return $.evolve({ name: "" }).run(
        SendMessage.make({ message: { _tag: "SaveDrill", drill } }),
      );
    },
    ClickedResume: ($, { id }) => {
      const { props } = $;
      const drill = props.drills.find((each) => each.id === id);
      const place = props.places.find((each) => each.id === id);

      if (!drill || !place || place.gone) {
        return $.model;
      }
      const { tempo } = drill;
      const bpm = tempo._tag === "Ramp" ? tempo.start : tempo.bpm;
      const { loop } = place;

      return $.evolve({
        open: false,
        active:
          tempo._tag === "Ramp" && loop
            ? {
                name: drill.name,
                loop,
                ramp: { start: tempo.start, step: tempo.step, every: tempo.every, max: tempo.max },
                passes: 0,
                bpm,
                seen: false,
                started: false,
                time: loop[0],
              }
            : null,
      })
        .run(ControlPlayer.make({ control: Control.SetLoop({ loop }) }))
        .run(ControlPlayer.make({ control: Control.SetRate({ rate: bpm / props.bpm }) }))
        .run(ControlPlayer.make({ control: Control.Seek({ time: loop?.[0] ?? 0 }) }))
        .emit(DrillsEvents.Applied({ sound: drill.mix }));
    },
    StartedRename: ($, { id }) =>
      $.evolve({
        renaming: { id, text: $.props.drills.find((drill) => drill.id === id)?.name ?? "" },
      }),
    TypedRename: ($, { text }) =>
      $.model.renaming ? $.evolve({ renaming: { ...$.model.renaming, text } }) : $.model,
    CancelledRename: ($) => $.evolve({ renaming: null }),
    CommittedRename: ($) => {
      const { renaming } = $.model;
      const name = renaming?.text.trim() ?? "";
      const drill = renaming && $.props.drills.find((each) => each.id === renaming.id);

      return !drill || name === "" || name === drill.name
        ? $.evolve({ renaming: null })
        : $.evolve({ renaming: null }).run(
            SendMessage.make({ message: { _tag: "SaveDrill", drill: { ...drill, name } } }),
          );
    },
    ClickedDelete: ($, { id }) =>
      $.run(SendMessage.make({ message: { _tag: "DeleteDrill", drill: id } })),
    EndedRamp: ($) => $.evolve({ active: null }),
  },
  subscriptions: ({ model, props }) => [
    Subscription.make(
      "player",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map(({ time, playing, loop, rate }) =>
          DrillsMessage.ChangedPlayer({ time, playing, loop, rate }),
        ),
      ),
    ),
    // The panel's key, and Esc while a ramp runs: one subscription, since a document event has one key.
    HtmlSubscription.onDocument(
      "keydown",
      (press) =>
        press.key === "Escape" && model.active
          ? DrillsMessage.EndedRamp()
          : bindings.practicePanel(press) && !press.editable && props.shown
            ? DrillsMessage.PressedDrillKey()
            : undefined,
      { preventDefault: true },
    ),
  ],
  view: (h, model) => {
    const { active, renaming, draft } = model;
    const { drills, places, passage, passageLabel } = h.props;
    const ramp = model.rampOn ? parseRamp(draft) : undefined;
    const pass = active ? `Pass ${active.passes + 1} · ${Math.round(active.bpm)} bpm` : "";
    const chip = active ? pass : passage ? `Drill ${passageLabel}` : "Drills";

    return h.div.class("practice").children(
      Popover(h, {
        key: "drills",
        props: { open: model.open, align: "end", sideOffset: 8 },
        onEmit: {
          RequestedOpen: () => DrillsMessage.RequestedOpen(),
          RequestedClose: () => DrillsMessage.RequestedClose(),
          Settled: () => undefined,
        },
        view: (popover) =>
          h.div.class("popover").children(
            popover
              .trigger({
                element: h.button.class("chip", active && "ramping").attrs({
                  type: "button",
                  title: `Drills (${bindings.hints.practicePanel})`,
                  "aria-label": "Drills",
                }),
              })
              .children(h.span.class(active ? "num" : "").children(chip)),
            popover.portal(h.dialog.class("portal"))?.children(
              popover.positioner(h.div.class("positioner")).children(
                popover.popup(h.div.class("panel").attr("style", "width: 340px")).children(
                  h.div.class("practice-save").children(
                    h.input
                      .class("field", "plain")
                      .attrs({
                        type: "text",
                        "aria-label": "Drill name",
                        placeholder: passageLabel,
                        spellcheck: "false",
                      })
                      .value(model.name)
                      .on("input", ({ value }) => DrillsMessage.TypedName({ text: value }))
                      .on("keydown", ({ key }) =>
                        key === "Enter" ? DrillsMessage.ClickedSave() : undefined,
                      ),
                    h.button
                      .class("btn", "primary")
                      .attrs({ type: "button", disabled: model.rampOn && !ramp ? "" : undefined })
                      .on("click", DrillsMessage.ClickedSave())
                      .children(`Drill ${passageLabel}`),
                  ),
                  h.div.class("mix-row", "mute").children(
                    h.button
                      .class("switch")
                      .attrs({
                        type: "button",
                        role: "switch",
                        "aria-checked": String(model.rampOn),
                        "aria-label": "Tempo ramp",
                      })
                      .on("click", DrillsMessage.ToggledRamp()),
                    h.span.children(
                      model.rampOn
                        ? "Tempo ramp"
                        : `Fixed at ${Math.round(h.props.bpm * model.rate)} bpm`,
                    ),
                  ),
                  model.rampOn &&
                    h.div.class("practice-ramp").children(
                      (
                        [
                          ["start", "Start", "bpm"],
                          ["step", "Step", "bpm"],
                          ["every", "Every", "passes"],
                          ["max", "Max", "bpm"],
                        ] as const
                      ).map(([field, label, unit]) =>
                        h.label.key(field).children(
                          h.span.class("muted").children(`${label} (${unit})`),
                          h.input
                            .class("field", "plain")
                            .attrs({ type: "number", "aria-label": label, step: "1" })
                            .value(draft[field])
                            .on("input", ({ value }) =>
                              DrillsMessage.TypedRamp({ field, text: value }),
                            )
                            .on("keydown", ({ key }) =>
                              key === "Enter" ? DrillsMessage.ClickedSave() : undefined,
                            ),
                        ),
                      ),
                    ),
                  drills.length === 0
                    ? h.p
                        .class("note", "muted")
                        .children("Select a passage, then drill it: a loop, a tempo and a mix.")
                    : h.div.class("practice-items").children(
                        drills.map((drill) => {
                          const place = places.find((each) => each.id === drill.id);

                          return h.div
                            .class("practice-row")
                            .key(drill.id)
                            .children(
                              renaming?.id === drill.id
                                ? h.input
                                    .class("field", "plain")
                                    .attrs({ type: "text", "aria-label": "Rename drill" })
                                    .value(renaming.text)
                                    .on("input", ({ value }) =>
                                      DrillsMessage.TypedRename({ text: value }),
                                    )
                                    .on("keydown", ({ key }) =>
                                      key === "Enter"
                                        ? DrillsMessage.CommittedRename()
                                        : key === "Escape"
                                          ? DrillsMessage.CancelledRename()
                                          : undefined,
                                    )
                                    .on("blur", DrillsMessage.CommittedRename())
                                    .onMount(FocusSelect())
                                : h.button
                                    .class("practice-apply")
                                    .attrs({
                                      type: "button",
                                      title: place?.gone
                                        ? "Its measures were deleted"
                                        : "Resume: loop, tempo and mix",
                                      disabled: place?.gone ? "" : undefined,
                                    })
                                    .on("click", DrillsMessage.ClickedResume({ id: drill.id }))
                                    .children(
                                      h.span.class("name").children(drill.name),
                                      h.span
                                        .class("meta", "muted")
                                        .children(
                                          [
                                            place && place.label !== drill.name && place.label,
                                            drill.tempo._tag === "Ramp"
                                              ? rampLabel(drill.tempo)
                                              : `${Math.round(drill.tempo.bpm)} bpm`,
                                            drill.mix.muted
                                              ? "Muted"
                                              : [
                                                  drill.mix.tab.on && "Tab",
                                                  drill.mix.backing.on && "Backing",
                                                  drill.mix.click.on && "Click",
                                                ]
                                                  .filter(Boolean)
                                                  .join(" + "),
                                          ]
                                            .filter(Boolean)
                                            .join(" · "),
                                        ),
                                    ),
                              IconButton(h, {
                                label: "Rename",
                                icon: "pencil",
                                small: true,
                                onClick: DrillsMessage.StartedRename({ id: drill.id }),
                              }),
                              IconButton(h, {
                                label: "Delete",
                                icon: "trash",
                                small: true,
                                onClick: DrillsMessage.ClickedDelete({ id: drill.id }),
                              }),
                            );
                        }),
                      ),
                ),
              ),
            ),
          ),
      }),
      active &&
        IconButton(h, {
          label: `End the ramp (Esc) · ${rampLabel(active.ramp)}`,
          icon: "x",
          small: true,
          onClick: DrillsMessage.EndedRamp(),
        }),
    );
  },
});
