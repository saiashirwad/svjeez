import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { App } from "./app/App.ts";
import { bootstrap } from "./product/bootstrap.ts";
import { LibraryStore } from "./product/store.ts";

const root = document.getElementById("root");

if (root === null) {
  throw new Error("index.html has no #root element to mount the app in.");
}

// A session first, so the score's connection finds its cookie.
await Effect.runPromise(bootstrap.pipe(Effect.provide(LibraryStore.layer)));

const Main = BrowserHost.mount(App, {}, root).pipe(Layer.provide(FetchHttpClient.layer));

Layer.launch(Main).pipe(Effect.runFork);

// The library sends what was changed offline when the connection is back: the window's event, as one the page listens to.
addEventListener("online", () => document.dispatchEvent(new CustomEvent("tab-player:online")));

// The app shell is kept for offline starts, in built pages only: the dev server serves modules that change.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  await navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}
