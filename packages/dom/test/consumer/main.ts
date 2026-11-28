import { captureScript, compile, film } from "@svjeez/dom";
import type { Snapshot } from "@svjeez/dom";
import { react } from "@svjeez/dom/react";
import { svelte } from "@svjeez/dom/svelte";
import { component, runFilm } from "@svjeez/dom/vite";

export const script: string = captureScript;

export const frameworks: Array<string> = [react.name, svelte.name];

export type { Snapshot };

export { compile, component, film, runFilm };
