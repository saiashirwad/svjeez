import { Component, Mount } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { Effect } from "effect";
import { Icon } from "./icons.ts";
import type { IconName } from "./icons.ts";

/** A square button with an icon, named by its title for the pointer and its label for a screen reader. */
export const IconButton = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly icon: IconName;
    readonly onClick: M;
    readonly active?: boolean;
    readonly small?: boolean;
    readonly disabled?: boolean;
  },
) =>
  h.button
    .class("ib", options.small === true && "small")
    .attrs({
      type: "button",
      title: options.label,
      disabled: options.disabled === true ? "" : undefined,
      "aria-label": options.label,
      "aria-pressed": options.active === undefined ? undefined : String(options.active),
    })
    .on("click", options.onClick)
    .children(Icon(h, options.icon));

/** Focuses the field as it appears and selects what is in it, as a rename starts. */
export const FocusSelect = Mount.make("FocusSelect", {}, (node: HTMLInputElement) =>
  Effect.sync(() => {
    node.focus();
    node.select();
  }).pipe(Effect.as(Component.noop)),
);

/** Focuses the element as it appears, as a field the user just asked for. */
export const FocusField = Mount.make("FocusField", {}, (node: HTMLElement) =>
  Effect.sync(() => node.focus()).pipe(Effect.as(Component.noop)),
);
