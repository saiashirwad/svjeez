import { join } from "node:path";
import { Console, Effect, FileSystem } from "effect";
import { Command, Flag } from "effect/cli";
import { renderFrames } from "../frames";
import { rateNote } from "../svg/rate";
import { validateSvg } from "../svg/validate";
import {
  PARAM_FLAGS,
  TIMES,
  background,
  colorScheme,
  optional,
  scale,
  sceneFile,
  times,
  toggle,
} from "./flags";
import { build, frameTimes, stageTimes } from "./load";
import { attempt, warnAll } from "./runtime";

/** A frame or sheet an earlier run wrote, which this run replaces. */
const WRITTEN = /^(frame-\d+-\d+_\d+s|sheet)\.png$/;

export const frames = Command.make(
  "frames",
  {
    file: sceneFile,
    times: times(TIMES),
    count: optional(
      Flag.Int("count").pipe(
        Flag.withAlias("n"),
        Flag.withDescription(
          "without --times, this many frames (default 6) across one loop, or from 0 to the end of a scene that plays once (loop: false)",
        ),
      ),
    ),
    out: Flag.String("out").pipe(
      Flag.withAlias("o"),
      Flag.withDefault("frames"),
      Flag.withDescription("the folder for the PNGs"),
    ),
    sheet: toggle("sheet", "also write sheet.png, every frame in a grid"),
    columns: optional(
      Flag.Int("columns").pipe(Flag.withDescription("the sheet's columns; implies --sheet")),
    ),
    scale: scale("PNGs"),
    "color-scheme": colorScheme,
    background,
    ...PARAM_FLAGS,
  },
  Effect.fn("frames")(function* (values) {
    const fs = yield* FileSystem.FileSystem;
    const built = yield* build(values.file, values);

    yield* warnAll([...built.warnings, ...validateSvg(built.svg).warnings]);

    const when = yield* frameTimes(values.times, values.count, stageTimes(built.scene));
    const rendered = yield* attempt(() =>
      renderFrames(built.svg, {
        ...when,
        duration: built.scene?.duration,
        scale: values.scale,
        scheme: values["color-scheme"],
        background: values.background,
        sheet: values.sheet || values.columns !== undefined ? { columns: values.columns } : false,
      }),
    );

    yield* fs.makeDirectory(values.out, { recursive: true });

    const stale = (yield* fs.readDirectory(values.out)).filter((name) => WRITTEN.test(name));
    yield* Effect.forEach(stale, (name) => fs.remove(join(values.out, name)), { discard: true });

    const pngs = [
      ...rendered.frames.map(({ time, png }, index) => ({
        path: join(
          values.out,
          `frame-${String(index).padStart(2, "0")}-${time.toFixed(3).replace(".", "_")}s.png`,
        ),
        png,
      })),
      ...(rendered.sheet ? [{ path: join(values.out, "sheet.png"), png: rendered.sheet }] : []),
    ];

    yield* Effect.forEach(pngs, ({ path, png }) => fs.writeFile(path, png), {
      concurrency: "unbounded",
      discard: true,
    });

    const length = `${Number(rendered.duration.toFixed(3))}s`;
    const rate =
      rendered.playbackRate === 1 ? "" : ` (${rateNote(rendered.duration, rendered.playbackRate)})`;

    yield* Console.log(
      `${rendered.loops ? `loop ${length}` : `plays once, ${length}, last frame held`}${rate}, ${rendered.scheme}\n${pngs.map(({ path }) => path).join("\n")}`,
    );
  }),
).pipe(
  Command.withDescription(
    "Render PNG frames of a scene in headless Chromium, and a sheet of them.",
  ),
);
