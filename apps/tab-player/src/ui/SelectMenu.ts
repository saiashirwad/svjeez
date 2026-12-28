import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Select } from "@effect/ui-kit";
import { Schema } from "effect";
import { Icon } from "../ui/icons.ts";

export const SelectMenuMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  Picked: { value: Schema.NullOr(Schema.Union([Schema.String, Schema.Array(Schema.String)])) },
});

export const SelectMenuEvents = UiSchema.TaggedEnum({
  Picked: { value: Schema.String },
});

/** Reusable headless combobox/select component with its open state kept locally. */
export const SelectMenu = Html.component({
  name: "SelectMenu",
  props: Schema.Struct({
    label: Schema.String,
    value: Schema.String,
    placeholder: Schema.optional(Schema.String),
    items: Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String })),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: SelectMenuMessage,
  events: SelectMenuEvents,
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false }),
    Picked: ($, { value }) =>
      typeof value === "string"
        ? $.evolve({ open: false }).emit(SelectMenuEvents.Picked({ value }))
        : $.evolve({ open: false }),
  },
  view: (h, model) =>
    Select(h, {
      props: {
        open: model.open,
        value: h.props.value === "" ? null : h.props.value,
        ...(h.props.placeholder !== undefined && { placeholder: h.props.placeholder }),
        items: h.props.items,
        alignItemWithTrigger: false,
        side: "bottom",
        align: "start",
        sideOffset: 4,
      },
      onEmit: {
        RequestedOpen: () => SelectMenuMessage.RequestedOpen(),
        RequestedClose: () => SelectMenuMessage.RequestedClose(),
        Picked: ({ value }) => SelectMenuMessage.Picked({ value }),
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.class("select").children(
          select
            .trigger(
              h.button.class("select-trigger").attrs({
                type: "button",
                "aria-label": h.props.label,
              }),
            )
            .children(
              select.value(h.span.class("select-value", h.props.value === "" && "muted")),
              select.icon(h.span.class("select-icon")).children(Icon(h, "chevronDown")),
            ),
          select.positioner(h.div.class("select-positioner")).children(
            select.popup(h.div.class("panel", "select-popup")).children(
              h.props.items.map((item) =>
                select.item({ element: h.div.class("select-item"), value: item.value }).children(
                  select.itemText(h.div).children(item.label),
                  select
                    .itemIndicator({
                      element: h.span.class("select-check"),
                      value: item.value,
                    })
                    ?.children(Icon(h, "check")),
                ),
              ),
            ),
          ),
        ),
    }),
});
