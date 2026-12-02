import { Command, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import { Effect, Layer, Schema, Stream } from "effect";
import { SoundSettings } from "../audio/settings.ts";
import { BASE_BPM } from "../doc/score.ts";
import { Control, ControlPlayer, Playback } from "../stage/playback.ts";
import { bindings } from "../stage/bindings.ts";
import { IconButton, FocusSelect } from "../ui/IconButton.ts";
import { Item, autoName, loopOf, rampLabel, spanOf } from "./model.ts";
import { bpmAfter, parseRamp, Ramp, wrapped } from "./ramp.ts";
import { PracticeStore } from "./store.ts";
import "./practice.css";

const Span = Schema.Tuple([Schema.Finite, Schema.Finite]);
const Part = Schema.Struct({ start: Schema.Finite, end: Schema.Finite });

/** Replaces a score's practice items. */
export class WriteItems extends Command.Service<WriteItems>()("practice/WriteItems", {
  args: { scoreId: Schema.String, items: Schema.Array(Item) },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* PracticeStore;

      return ({ scoreId, items }) => store.put(scoreId, items);
    }),
  );
}

/** Adds one item to a score's list, as an agent's command does. */
export class AddItem extends Command.Service<AddItem>()("practice/AddItem", {
  args: { scoreId: Schema.String, item: Item },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* PracticeStore;

      return ({ scoreId, item }) =>
        Effect.flatMap(store.items(scoreId), (items) => store.put(scoreId, [...items, item]));
    }),
  );
}

/** The Commands that write the practice items: provide with `PracticeStore`. */
export const PracticeLive = Layer.mergeAll(WriteItems.layer, AddItem.layer);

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
type Active = typeof Active.Type;

const Field = Schema.Literals(["start", "step", "every", "max"]);

const PracticeMessage = UiSchema.TaggedEnum({
  LoadedItems: { items: Schema.Array(Item) },
  ChangedPlayer: {
    time: Schema.Finite,
    playing: Schema.Boolean,
    loop: Schema.NullOr(Span),
    rate: Schema.Finite,
  },
  RequestedOpen: {},
  RequestedClose: {},
  PressedPracticeKey: {},
  TypedName: { text: Schema.String },
  ToggledRamp: {},
  TypedRamp: { field: Field, text: Schema.String },
  ClickedSave: {},
  ClickedApply: { id: Schema.String },
  StartedRename: { id: Schema.String },
  TypedRename: { text: Schema.String },
  CancelledRename: {},
  CommittedRename: {},
  ClickedDelete: { id: Schema.String },
  EndedRamp: {},
});

const PracticeEvents = UiSchema.TaggedEnum({ Applied: { sound: SoundSettings } });

const PracticeDef = Html.component({
  name: "Practice",
  props: Schema.Struct({
    scoreId: Schema.String,
    /** What the page plays now: an item saves it, and applying one hands one back. */
    sound: SoundSettings,
    measures: Schema.Array(Part),
    beats: Schema.Array(Part),
  }),
  model: Schema.Struct({
    items: Schema.Array(Item),
    open: Schema.Boolean,
    /** The loop, in seconds, and the speed against the tab's: what a saved item takes. */
    loop: Schema.NullOr(Span),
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
  message: PracticeMessage,
  events: PracticeEvents,
});

const near = (a: readonly [number, number], b: readonly [number, number]) =>
  Math.abs(a[0] - b[0]) < 1e-3 && Math.abs(a[1] - b[1]) < 1e-3;

/**
 * Practice items on a score: a named loop, tempo, sound and optional tempo ramp, kept on this device. Applying an item
 * with a ramp starts it: each pass of the loop the player completes raises the tempo by a step until the maximum, and
 * the bar shows where it is. Stopping the player, changing the loop or Esc ends it.
 */
export const Practice = PracticeDef.make({
  init: () => ({
    items: [],
    open: false,
    loop: null,
    rate: 1,
    playing: false,
    name: "",
    rampOn: false,
    draft: { start: "", step: "", every: "", max: "" },
    renaming: null,
    active: null,
  }),
  update: {
    LoadedItems: ($, { items }) => $.evolve({ items }),
    ChangedPlayer: ($, { time, playing, loop, rate }) => {
      const { model } = $;
      const { active } = model;

      if (!active) {
        return loop?.[0] === model.loop?.[0] &&
          loop?.[1] === model.loop?.[1] &&
          rate === model.rate &&
          playing === model.playing
          ? model
          : $.evolve({ loop, rate, playing });
      }
      const matches = loop !== null && near(loop, active.loop);
      const stopped = active.started && !playing;

      if ((active.seen && !matches) || stopped) {
        return $.evolve({ loop, rate, playing, active: null });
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
        loop,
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
        : next.run(ControlPlayer.make({ control: Control.SetRate({ rate: bpm / BASE_BPM }) }));
    },
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false, renaming: null }),
    PressedPracticeKey: ($) => $.evolve({ open: !$.model.open, renaming: null }),
    TypedName: ($, { text }) => $.evolve({ name: text }),
    ToggledRamp: ($) => {
      const bpm = String(Math.round(BASE_BPM * $.model.rate));
      const { draft } = $.model;

      return $.evolve({
        rampOn: !$.model.rampOn,
        draft:
          draft.start === ""
            ? { start: bpm, step: "4", every: "2", max: String(Math.min(240, Number(bpm) + 30)) }
            : draft,
      });
    },
    TypedRamp: ($, { field, text }) => $.evolve({ draft: { ...$.model.draft, [field]: text } }),
    ClickedSave: ($) => {
      const { model, props } = $;
      const ramp = model.rampOn ? parseRamp(model.draft) : undefined;

      if (model.rampOn && !ramp) {
        return model;
      }
      const loop = (model.loop && loopOf(model.loop, props)) ?? null;
      const bpm = ramp?.start ?? Math.round(BASE_BPM * model.rate);
      const item: Item = {
        id: crypto.randomUUID(),
        name: model.name.trim() || autoName(loop),
        loop,
        bpm,
        sound: props.sound,
        ramp: ramp ?? null,
        created: Date.now(),
      };

      return $.evolve({ items: [...model.items, item], name: "" }).run(
        WriteItems.make({ scoreId: props.scoreId, items: [...model.items, item] }),
      );
    },
    ClickedApply: ($, { id }) => {
      const { model, props } = $;
      const item = model.items.find((each) => each.id === id);
      const span = item?.loop ? spanOf(item.loop, props) : undefined;

      if (!item || (item.loop && !span)) {
        return model;
      }
      const bpm = item.ramp?.start ?? item.bpm;

      return $.evolve({
        open: false,
        active:
          item.ramp && span
            ? {
                name: item.name,
                loop: span,
                ramp: item.ramp,
                passes: 0,
                bpm,
                seen: false,
                started: false,
                time: span[0],
              }
            : null,
      })
        .run(ControlPlayer.make({ control: Control.SetLoop({ loop: span ?? null }) }))
        .run(ControlPlayer.make({ control: Control.SetRate({ rate: bpm / BASE_BPM }) }))
        .run(ControlPlayer.make({ control: Control.Seek({ time: span?.[0] ?? 0 }) }))
        .emit(PracticeEvents.Applied({ sound: item.sound }));
    },
    StartedRename: ($, { id }) =>
      $.evolve({
        renaming: { id, text: $.model.items.find((item) => item.id === id)?.name ?? "" },
      }),
    TypedRename: ($, { text }) =>
      $.model.renaming ? $.evolve({ renaming: { ...$.model.renaming, text } }) : $.model,
    CancelledRename: ($) => $.evolve({ renaming: null }),
    CommittedRename: ($) => {
      const { renaming, items } = $.model;
      const name = renaming?.text.trim() ?? "";

      if (!renaming || name === "") {
        return $.evolve({ renaming: null });
      }
      const renamed = items.map((item) => (item.id === renaming.id ? { ...item, name } : item));

      return $.evolve({ items: renamed, renaming: null }).run(
        WriteItems.make({ scoreId: $.props.scoreId, items: renamed }),
      );
    },
    ClickedDelete: ($, { id }) => {
      const kept = $.model.items.filter((item) => item.id !== id);

      return $.evolve({ items: kept }).run(
        WriteItems.make({ scoreId: $.props.scoreId, items: kept }),
      );
    },
    EndedRamp: ($) => $.evolve({ active: null }),
  },
  subscriptions: ({ model, props }) => [
    Subscription.make("items", props.scoreId, () =>
      Stream.unwrap(
        Effect.map(Effect.service(PracticeStore), (store) =>
          store
            .watch(props.scoreId)
            .pipe(Stream.map((items) => PracticeMessage.LoadedItems({ items }))),
        ),
      ),
    ),
    Subscription.make(
      "player",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map(({ time, playing, loop, rate }) =>
          PracticeMessage.ChangedPlayer({ time, playing, loop, rate }),
        ),
      ),
    ),
    // The panel's key, and Esc while a ramp runs: one subscription, since a document event has one key.
    HtmlSubscription.onDocument(
      "keydown",
      (press) =>
        press.key === "Escape" && model.active
          ? PracticeMessage.EndedRamp()
          : bindings.practicePanel(press) && !press.editable
            ? PracticeMessage.PressedPracticeKey()
            : undefined,
      { preventDefault: true },
    ),
  ],
  view: (h, model) => {
    const { items, active, renaming, draft } = model;
    const ramp = model.rampOn ? parseRamp(draft) : undefined;
    const pass = active ? `Pass ${active.passes + 1} · ${Math.round(active.bpm)} bpm` : "";
    const shown = active?.ramp;

    return h.div.class("practice").children(
      Popover(h, {
        key: "practice",
        props: { open: model.open, align: "end", sideOffset: 8 },
        onEmit: {
          RequestedOpen: () => PracticeMessage.RequestedOpen(),
          RequestedClose: () => PracticeMessage.RequestedClose(),
          Settled: () => undefined,
        },
        view: (popover) =>
          h.div.class("popover").children(
            popover
              .trigger({
                element: h.button.class("chip", active && "ramping").attrs({
                  type: "button",
                  title: `Practice (${bindings.hints.practicePanel})`,
                  "aria-label": "Practice",
                }),
              })
              .children(h.span.class(active ? "num" : "").children(active ? pass : "Practice")),
            popover.portal(h.dialog.class("portal"))?.children(
              popover.positioner(h.div.class("positioner")).children(
                popover.popup(h.div.class("panel").attr("style", "width: 340px")).children(
                  h.div.class("practice-save").children(
                    h.input
                      .class("field", "plain")
                      .attrs({
                        type: "text",
                        "aria-label": "Item name",
                        placeholder: autoName((model.loop && loopOf(model.loop, h.props)) || null),
                        spellcheck: "false",
                      })
                      .value(model.name)
                      .on("input", ({ value }) => PracticeMessage.TypedName({ text: value }))
                      .on("keydown", ({ key }) =>
                        key === "Enter" ? PracticeMessage.ClickedSave() : undefined,
                      ),
                    h.button
                      .class("btn", "primary")
                      .attrs({ type: "button", disabled: model.rampOn && !ramp ? "" : undefined })
                      .on("click", PracticeMessage.ClickedSave())
                      .children("Save current"),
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
                      .on("click", PracticeMessage.ToggledRamp()),
                    h.span.children("Tempo ramp"),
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
                              PracticeMessage.TypedRamp({ field, text: value }),
                            )
                            .on("keydown", ({ key }) =>
                              key === "Enter" ? PracticeMessage.ClickedSave() : undefined,
                            ),
                        ),
                      ),
                    ),
                  items.length === 0
                    ? h.p
                        .class("note", "muted")
                        .children("Loop a stretch, set a tempo and sound, then save it.")
                    : h.div.class("practice-items").children(
                        items.map((item) =>
                          h.div
                            .class("practice-row")
                            .key(item.id)
                            .children(
                              renaming?.id === item.id
                                ? h.input
                                    .class("field", "plain")
                                    .attrs({ type: "text", "aria-label": "Rename item" })
                                    .value(renaming.text)
                                    .on("input", ({ value }) =>
                                      PracticeMessage.TypedRename({ text: value }),
                                    )
                                    .on("keydown", ({ key }) =>
                                      key === "Enter"
                                        ? PracticeMessage.CommittedRename()
                                        : key === "Escape"
                                          ? PracticeMessage.CancelledRename()
                                          : undefined,
                                    )
                                    .on("blur", PracticeMessage.CommittedRename())
                                    .onMount(FocusSelect())
                                : h.button
                                    .class("practice-apply")
                                    .attrs({
                                      type: "button",
                                      title: "Apply: loop, tempo and sound",
                                    })
                                    .on("click", PracticeMessage.ClickedApply({ id: item.id }))
                                    .children(
                                      h.span.class("name").children(item.name),
                                      h.span
                                        .class("meta", "muted")
                                        .children(
                                          [
                                            item.name !== autoName(item.loop) &&
                                              autoName(item.loop),
                                            item.ramp
                                              ? rampLabel(item.ramp)
                                              : `${Math.round(item.bpm)} bpm`,
                                            item.sound.muted
                                              ? "Muted"
                                              : [
                                                  item.sound.tab.on && "Tab",
                                                  item.sound.backing.on && "Backing",
                                                  item.sound.click.on && "Click",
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
                                onClick: PracticeMessage.StartedRename({ id: item.id }),
                              }),
                              IconButton(h, {
                                label: "Delete",
                                icon: "trash",
                                small: true,
                                onClick: PracticeMessage.ClickedDelete({ id: item.id }),
                              }),
                            ),
                        ),
                      ),
                ),
              ),
            ),
          ),
      }),
      active &&
        IconButton(h, {
          label: `End the ramp (Esc)${shown ? ` · ${rampLabel(shown)}` : ""}`,
          icon: "x",
          small: true,
          onClick: PracticeMessage.EndedRamp(),
        }),
    );
  },
});
