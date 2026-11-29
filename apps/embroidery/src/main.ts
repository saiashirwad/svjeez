import { BrowserHost } from "@effect/ui/html";
import { Effect, Layer } from "effect";
import { App } from "./app/App.ts";
import { lampCSS } from "./work/lamp.ts";

const root = document.getElementById("root");

if (root === null) {
  throw new Error("index.html has no #root element to mount the app in.");
}

// The lamp's CSS is the same for every look: each silk's tone in each bin of float directions.
const lamp = new CSSStyleSheet();
lamp.replaceSync(lampCSS);
document.adoptedStyleSheets.push(lamp);

const Main = BrowserHost.mount(App, {}, root);

Layer.launch(Main).pipe(Effect.runFork);
