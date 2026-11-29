import { Command, Component } from "@effect/ui";
import { Effect, Schema } from "effect";
import { emitSvg } from "svjeez/render";
import { card, CARD_SIZE, swatch } from "../work/card.ts";
import { fromImage, LONG_SIDE, subjectOf } from "../work/fromImage.ts";
import { keepImported } from "../work/imported.ts";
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

/** Reads a picture, works it into a pattern, leaving its background as bare cloth, and keeps it as the imported one. */
export const ImportImage = Command.make(
  "ImportImage",
  { args: { file: Schema.instanceOf(File) } },
  ({ file }) =>
    Effect.gen(function* () {
      if (!file.type.startsWith("image/")) {
        return yield* Effect.fail("That file is not an image.");
      }
      const bitmap = yield* Effect.tryPromise({
        try: () => createImageBitmap(file),
        catch: () => "That image could not be read.",
      });
      const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
      const [width, height] = [Math.round(bitmap.width * scale), Math.round(bitmap.height * scale)];
      const context = Object.assign(document.createElement("canvas"), { width, height }).getContext(
        "2d",
        {
          willReadFrequently: true,
        },
      );
      if (!context) {
        return yield* Effect.fail("That image could not be read.");
      }
      context.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();
      const pixels = context.getImageData(0, 0, width, height);
      const pattern = fromImage(pixels, subjectOf(pixels));
      if (pattern.hero.length + pattern.fine.length === 0) {
        return yield* Effect.fail("There is nothing in that image to stitch.");
      }
      yield* Effect.try(() => keepImported(pattern)).pipe(Effect.ignore);
      return StudioMessage.Imported();
    }).pipe(Effect.catch((error) => Effect.succeed(StudioMessage.FailedImport({ note: error })))),
);

/** Pins the look: its cloth and finished work as a small picture, its colours written in so the picture stands alone. */
export const MakePin = Command.make("MakePin", { args: { look: Look } }, ({ look }) =>
  Effect.tryPromise(async () => {
    const paint = Object.entries(paintOf(look));
    const layers = [swatch(look.weave, CARD_SIZE), card(cardLook(look))].map((scene) => {
      // A scene is only given the colours it has tokens for.
      const resolve = Object.fromEntries(paint.filter(([name]) => name in scene.tokens));
      return Object.assign(new Image(), {
        src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(emitSvg(scene, { prefix: "pin-", resolve }))}`,
      });
    });
    await Promise.all(layers.map((image) => image.decode()));
    const canvas = Object.assign(document.createElement("canvas"), { width: 360, height: 320 });
    for (const image of layers) {
      canvas.getContext("2d")?.drawImage(image, 0, 0, 360, 320);
    }
    return canvas.toDataURL("image/jpeg", 0.8);
  }).pipe(
    Effect.match({
      onSuccess: (img) => StudioMessage.Kept({ pin: { img, look, label: labelOf(look) } }),
      onFailure: () => Component.noop,
    }),
  ),
);
