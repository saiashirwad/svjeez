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
