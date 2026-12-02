import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit";
import { Layer, Schema } from "effect";
import { DrawTab } from "../queries/DrawTab.ts";
import { SoundLive } from "../audio/Sound.ts";
import { PlaybackLive } from "../stage/playback.ts";
import { SyncLive } from "../sync/sync.ts";
import { LibraryLive, Product } from "../product/Product.ts";
import { LocalLive } from "../product/LocalScore.ts";
import { LibraryStore } from "../product/store.ts";
import { FretboardLive } from "../fretboard/mode.ts";
import { ReplicaStore } from "tab-sync/replica";
import { PracticeLive } from "../practice/Practice.ts";
import { PracticeStore } from "../practice/store.ts";

/** The page: the player in its library and account, and the toasts they post, over one player and one drawing cache. */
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
      // The commands over this device's history and files need the page's `Sync`, to make a restore an edit of it.
      Layer.provideMerge(
        Layer.provide(
          LocalLive,
          Layer.mergeAll(LibraryStore.layer, ReplicaStore.layer, PracticeStore.layer),
        ),
        SyncLive,
      ),
      LibraryLive,
      Layer.provideMerge(PracticeLive, PracticeStore.layer),
      FretboardLive,
    ),
  ),
);
