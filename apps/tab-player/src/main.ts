import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { App } from "./app/App.ts";

const root = document.getElementById("root");

if (root === null) {
  throw new Error("index.html has no #root element to mount the app in.");
}

const Main = BrowserHost.mount(App, {}, root).pipe(Layer.provide(FetchHttpClient.layer));

Layer.launch(Main).pipe(Effect.runFork);

// A .txt, .tab or exported .json dropped on the page is imported: its text goes to the library, as an event it listens to.
addEventListener("dragover", (event) => event.preventDefault());
addEventListener("drop", (event: DragEvent) => {
  event.preventDefault();
  Promise.all(
    [...(event.dataTransfer?.files ?? [])].flatMap((file) =>
      /\.(txt|tab|json)$/i.test(file.name)
        ? [file.text().then((text) => ({ name: file.name, text }))]
        : [],
    ),
  ).then(
    (files) => document.dispatchEvent(new CustomEvent("tab-player:dropped", { detail: files })),
    () => undefined,
  );
});
