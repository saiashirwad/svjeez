import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { App } from "./app/App.ts";
import { required } from "./ui/required.ts";

const Main = BrowserHost.mount(App, {}, required(document.getElementById("root"))).pipe(
  Layer.provide(FetchHttpClient.layer),
);

Layer.launch(Main).pipe(Effect.runFork);
