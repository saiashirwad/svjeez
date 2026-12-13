import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema, Number as Num } from "effect";
import { TrackPointer } from "../ui/pointer.ts";
import { stepOf } from "../ui/keys.ts";

export const ValueChipMessage = UiSchema.TaggedEnum({
  PressedChip: { x: Schema.Finite },
  DraggedChip: { x: Schema.Finite },
  DoubleClickedChip: {},
  PressedChipKey: { key: Schema.String, shift: Schema.Boolean },
  UpdatedField: { value: Schema.String },
  PressedFieldKey: { key: Schema.String },
  BlurredField: {},
});

/** `Adjusted` asks for a new value, from a drag, an arrow key or typing one in. */
export const ValueChipEvents = UiSchema.TaggedEnum({ Adjusted: { value: Schema.Finite } });

/** Focuses and selects the field's text as it appears, so typing replaces the value. */
const SelectField = Mount.make("SelectField", {}, (node: HTMLInputElement) =>
  Effect.sync(() => {
    node.focus();
    node.select();
  }).pipe(Effect.as(Component.noop)),
);

const ValueChipDef = Html.component({
  name: "ValueChip",
  props: Schema.Struct({
    label: Schema.String,
    unit: Schema.String,
    value: Schema.Finite,
    min: Schema.Finite,
    max: Schema.Finite,
  }),
  model: Schema.Struct({
    editing: Schema.Boolean,
    draft: Schema.String,
    /** Where a drag started: the value then, and the pointer's x. */
    from: Schema.Finite,
    startX: Schema.Finite,
  }),
  message: ValueChipMessage,
  events: ValueChipEvents,
});

interface Range {
  readonly value: number;
  readonly min: number;
  readonly max: number;
}

/** `value` as a whole step inside the range, or undefined when that is the value already. */
const snap = ({ value, min, max }: Range, next: number): number | undefined => {
  const snapped = Num.clamp(Math.round(next), { minimum: min, maximum: max });

  return snapped === value || !Number.isFinite(snapped) ? undefined : snapped;
};

/** What was typed, as a value to ask for, when it is a number other than the value. */
const typedValue = (range: Range, draft: string): number | undefined =>
  draft.trim() === "" || !Number.isFinite(Number(draft)) ? undefined : snap(range, Number(draft));

/** A number with a unit: drag sideways on it to change it, arrow keys step it, and a double click types it in. */
export const ValueChip = ValueChipDef.make({
  init: () => ({ editing: false, draft: "", from: 0, startX: 0 }),
  update: {
    PressedChip: ($, { x }) => $.evolve({ from: $.props.value, startX: x }),
    DraggedChip: ($, { x }) => {
      const { min, max } = $.props;
      const value = snap($.props, $.model.from + ((x - $.model.startX) * (max - min)) / 220);

      return value === undefined ? $.model : $.emit(ValueChipEvents.Adjusted({ value }));
    },
    DoubleClickedChip: ($) => $.evolve({ editing: true, draft: String($.props.value) }),
    PressedChipKey: ($, { key, shift }) => {
      const value = snap($.props, $.props.value + stepOf(key) * (shift ? 10 : 1));

      return value === undefined ? $.model : $.emit(ValueChipEvents.Adjusted({ value }));
    },
    UpdatedField: ($, { value }) => $.evolve({ draft: value }),
    PressedFieldKey: ($, { key }) => {
      if (key === "Escape") {
        return $.evolve({ editing: false });
      }
      if (key !== "Enter") {
        return $.model;
      }
      const value = typedValue($.props, $.model.draft);
      const closed = $.evolve({ editing: false });

      return value === undefined ? closed : closed.emit(ValueChipEvents.Adjusted({ value }));
    },
    BlurredField: ($) => {
      const value = typedValue($.props, $.model.draft);
      const closed = $.evolve({ editing: false });

      return !$.model.editing || value === undefined
        ? closed
        : closed.emit(ValueChipEvents.Adjusted({ value }));
    },
  },
  view: (h, model) => {
    const { label, unit, value, min, max } = h.props;

    return model.editing
      ? h.input
          .class("chip", "edit")
          .attrs({ type: "number", "aria-label": label, min: String(min), max: String(max) })
          .value(model.draft)
          .on("input", ({ value }) => ValueChipMessage.UpdatedField({ value }))
          .on("keydown", ({ key }) =>
            key === "Enter" || key === "Escape"
              ? ValueChipMessage.PressedFieldKey({ key })
              : undefined,
          )
          .on("blur", ValueChipMessage.BlurredField())
          .onMount(SelectField())
      : h.div
          .class("chip", "value")
          .attrs({
            role: "spinbutton",
            tabindex: "0",
            "aria-label": label,
            "aria-valuemin": String(min),
            "aria-valuemax": String(max),
            "aria-valuenow": String(value),
            title: `${label}: drag or double-click to edit`,
          })
          .on("dblclick", ValueChipMessage.DoubleClickedChip())
          .on(
            "keydown",
            ({ key, shift }) =>
              stepOf(key) === 0 ? undefined : ValueChipMessage.PressedChipKey({ key, shift }),
            { preventDefault: true },
          )
          .onMount(
            TrackPointer().pipe(
              Mount.map((fact) =>
                fact._tag === "Pressed"
                  ? ValueChipMessage.PressedChip({ x: fact.x })
                  : fact._tag === "Moved" && fact.held
                    ? ValueChipMessage.DraggedChip({ x: fact.x })
                    : Component.noop,
              ),
            ),
          )
          .children(
            h.span.class("num").children(String(value)),
            h.span.class("unit").children(unit),
          );
  },
});
