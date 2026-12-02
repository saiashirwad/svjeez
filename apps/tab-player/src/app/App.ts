import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit";
import { Layer, Schema } from "effect";
import { SoundLive } from "../audio/Sound.ts";
import { ConnectionLive } from "../connection/Connection.ts";
import { FretboardLive } from "../fretboard/mode.ts";
import { CallLibrary, Product } from "../product/Product.ts";
import { DrawTab } from "../queries/DrawTab.ts";
import { PlaybackLive } from "../stage/playback.ts";

/** The page: the player in its library, and the toasts they post, over one player, one connection and one drawing cache. */
const AppNoDeps = Html.component({
  name: "App",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    ToastProvider(h, {
      props: { timeout: 4000, limit: 1 },
      view: (toastProvider) =>
        h.div.children(
          Product(h, {}),
          toastProvider.viewport(h.div.class("toasts")).children(
            toastProvider.toasts.map((toast) =>
              toastProvider
                .root({ element: h.div.class("toast"), toast })
                .attr("role", "status")
                .children(
                  toastProvider.title({ element: h.span, toast }).children(toast.title ?? ""),
                ),
            ),
          ),
        ),
    }),
});

export const App = AppNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      Layer.provideMerge(SoundLive, PlaybackLive),
      DrawTab.layer,
      ConnectionLive,
      CallLibrary.layer,
      FretboardLive,
    ),
  ),
);
