import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { App } from "./app/App.ts";

const root = document.getElementById("root");

if (root === null) {
  throw new Error("index.html has no #root element to mount the app in.");
}

const Main = BrowserHost.mount(App, {}, root);

Layer.launch(Main).pipe(Effect.runFork);
