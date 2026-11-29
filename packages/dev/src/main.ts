#!/usr/bin/env bun
import { BunRuntime, BunServices } from "@effect/platform-bun";
import { Effect, FileSystem, Layer, Path } from "effect";
import { Argument, Command, Flag } from "effect/cli";
import { serve } from "./server.ts";

const dev = Command.make(
  "svjeez-dev",
  {
    target: Argument.String("target").pipe(
      Argument.withDescription("A scene file to open, or a directory to pick scenes from."),
      Argument.withDefault("."),
    ),
    port: Flag.Int("port").pipe(
      Flag.withDescription("The port to serve on; the next free one when it is taken."),
      Flag.withDefault(5173),
    ),
  },
  ({ target, port }) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const at = path.resolve(target);
      const project = (yield* fs.stat(at)).type === "Directory";
      const root = project ? at : path.dirname(at);

      return yield* Layer.launch(
        serve({
          root,
          mode: project ? "project" : "file",
          ...(!project && { file: at }),
          port,
          title: project ? path.basename(root) + "/" : path.basename(at),
        }),
      );
    }),
).pipe(
  Command.withDescription(
    "Open a scene, turn every constant it is written with, and watch the SVG answer.",
  ),
);

Command.run(dev, { version: "0.8.0" }).pipe(Effect.provide(BunServices.layer), BunRuntime.runMain);
