import { Mount } from "@effect/ui";
import type { Component } from "@effect/ui";
import { Effect, Option, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { DrawScene } from "../queries/DrawScene.ts";

/**
 * Writes an SVG string into the node, and again whenever it changes. An empty string, a drawing not ready yet, keeps
 * what is there, so the node never collapses while its next drawing loads.
 */
export const WriteSvg = Mount.makeStream(
  "WriteSvg",
  { args: { svg: Schema.String } },
  (node: HTMLElement, _args, changes) =>
    changes.pipe(
      Stream.map(({ svg }) => svg),
      Stream.filter((svg) => svg !== ""),
      Stream.changes,
      Stream.tap((svg) =>
        Effect.sync(() => {
          node.innerHTML = svg;
        }),
      ),
      Stream.drain,
    ),
);

/** Sets the page's own style, on <html>, whenever it changes: the CSS variables every drawing inherits. */
export const RootStyle = Mount.makeStream(
  "RootStyle",
  { args: { style: Schema.String } },
  (_node: HTMLElement, _args, changes) =>
    changes.pipe(
      Stream.map(({ style }) => style),
      Stream.changes,
      Stream.tap((style) =>
        Effect.sync(() => document.documentElement.setAttribute("style", style)),
      ),
      Stream.drain,
    ),
);

/** The SVG a `queryMany` holds for `args`, or empty until it has drawn it. */
export const drawnFor = (
  results: Component.KeyedResults<typeof DrawScene>,
  args: Parameters<typeof results.get>[0],
) =>
  Option.getOrUndefined(
    Option.flatMap(results.get(args), ({ result }) => AsyncResult.value(result)),
  )?.svg ?? "";
