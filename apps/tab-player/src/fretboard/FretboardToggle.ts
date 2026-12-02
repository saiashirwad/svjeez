import { UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Effect, Schema, Stream } from "effect";
import { Subscription } from "@effect/ui";
import { bindings } from "../stage/bindings.ts";
import { IconButton } from "../ui/IconButton.ts";
import { ChangeFretboard, Fretboard, FretboardChange, FretboardState, INITIAL } from "./mode.ts";

export const FretboardToggleMessage = UiSchema.TaggedEnum({
  ChangedFretboard: { state: FretboardState },
  Pressed: { change: FretboardChange },
});

/** The sidebar's button for the neck, and its key (N toggles it, Shift-N goes to the next mode). */
export const FretboardToggle = Html.component({
  name: "FretboardToggle",
  props: Schema.Struct({}),
  model: FretboardState,
  message: FretboardToggleMessage,
}).make({
  init: () => INITIAL,
  update: {
    ChangedFretboard: (_, { state }) => state,
    Pressed: ($, { change }) => $.run(ChangeFretboard.make({ change })),
  },
  subscriptions: () => [
    Subscription.make(
      "fretboard",
      Stream.unwrap(Effect.map(Effect.service(Fretboard), (service) => service.changes)).pipe(
        Stream.map((state) => FretboardToggleMessage.ChangedFretboard({ state })),
      ),
    ),
    HtmlSubscription.onDocument(
      "keydown",
      ({ key, shift, ctrl, meta, alt, editable, defaultPrevented }) =>
        key.toLowerCase() === bindings.keys.fretboard &&
        !ctrl &&
        !meta &&
        !alt &&
        !editable &&
        !defaultPrevented
          ? FretboardToggleMessage.Pressed({
              change: shift ? FretboardChange.Cycle() : FretboardChange.Toggle(),
            })
          : undefined,
      { preventDefault: true },
    ),
  ],
  view: (h, { mode }) =>
    IconButton(h, {
      label: "Fretboard (N)",
      icon: "fretboard",
      active: mode !== "off",
      onClick: FretboardToggleMessage.Pressed({ change: FretboardChange.Toggle() }),
    }),
});
