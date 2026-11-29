import { Component } from "@effect/ui";
import { DrawScene } from "../queries/DrawScene.ts";
import { Studio } from "./Studio.ts";

/** The page: the studio, over one drawing cache. */
export const App = Studio.pipe(Component.provide(DrawScene.layer));
