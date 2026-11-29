import { Command, Component } from "@effect/ui";
import { Effect, Schema } from "effect";
import { emitSvg } from "svjeez/render";
import { card } from "../work/card.ts";
import { cardLook, labelOf, paintOf } from "./look.ts";
import { Look, LookFromSearch, Pin, PINS, PinsFromJson, StudioMessage } from "./state.ts";

/** Puts the look in the address as its query string, so the page is a link to it. */
export const SaveLook = Command.make("SaveLook", { args: { look: Look } }, ({ look }) =>
  Schema.encodeEffect(LookFromSearch)(look).pipe(
    Effect.map((query) => history.replaceState(null, "", `?${query}`)),
    Effect.orDie,
    Effect.as(Component.noop),
  ),
);

/** Keeps the pins for the next visit. */
export const SavePins = Command.make(
  "SavePins",
  { args: { pins: Schema.Array(Pin) } },
  ({ pins }) =>
    Schema.encodeEffect(PinsFromJson)(pins).pipe(
      Effect.map((json) => localStorage.setItem(PINS, json)),
      Effect.orDie,
      Effect.as(Component.noop),
    ),
);

/** Copies the page's address, which holds the look. */
export const CopyLink = Command.make("CopyLink", {}, () =>
  Effect.tryPromise(() => navigator.clipboard.writeText(location.href)).pipe(
    Effect.match({
      onSuccess: () => StudioMessage.Copied({ what: "link" }),
      onFailure: () => Component.noop,
    }),
  ),
);

/** Copies the look as code. */
export const CopyCode = Command.make("CopyCode", { args: { text: Schema.String } }, ({ text }) =>
  Effect.tryPromise(() => navigator.clipboard.writeText(text)).pipe(
    Effect.match({
      onSuccess: () => StudioMessage.Copied({ what: "code" }),
      onFailure: () => Component.noop,
    }),
  ),
);

/** Back to the top of the page, where the card is. */
export const ScrollUp = Command.make("ScrollUp", {}, () =>
  Effect.sync(() => scrollTo({ top: 0, behavior: "smooth" })).pipe(Effect.as(Component.noop)),
);

/** Pins the look: its finished card as a small picture, its colours written in so the picture stands alone. */
export const MakePin = Command.make("MakePin", { args: { look: Look } }, ({ look }) =>
  Effect.tryPromise(async () => {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      emitSvg(card(cardLook(look)), { prefix: "pin-", resolve: paintOf(look) }),
    )}`;
    await image.decode();
    const canvas = Object.assign(document.createElement("canvas"), { width: 360, height: 320 });
    canvas.getContext("2d")?.drawImage(image, 0, 0, 360, 320);
    return canvas.toDataURL("image/jpeg", 0.8);
  }).pipe(
    Effect.match({
      onSuccess: (img) => StudioMessage.Kept({ pin: { img, look, label: labelOf(look) } }),
      onFailure: () => Component.noop,
    }),
  ),
);
