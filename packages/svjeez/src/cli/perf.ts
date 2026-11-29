import { Console, Effect } from "effect";
import { Command, Flag } from "effect/cli";
import { formatPerf, measurePerf } from "../frames";
import { validateSvg } from "../svg/validate";
import { PARAM_FLAGS, colorScheme, optional, sceneFile, toggle } from "./flags";
import { build } from "./load";
import { attempt, exitCode, usage, warnAll } from "./runtime";

export const perf = Command.make(
  "perf",
  {
    file: sceneFile,
    ms: Flag.Finite("ms").pipe(
      Flag.withDefault(3000),
      Flag.withDescription("how long to play each window, in milliseconds"),
    ),
    windows: Flag.Int("windows").pipe(
      Flag.withDefault(4),
      Flag.withDescription("how many windows to measure, spread across the scene's duration"),
    ),
    "fail-under": optional(
      Flag.Finite("fail-under").pipe(Flag.withDescription("exit 1 when the fps is below this")),
    ),
    json: toggle(
      "json",
      "print { fps, p95, dropped, main, style, smil, paint, worst, animations, duration, loops, size, windows, slowest }",
    ),
    "color-scheme": colorScheme,
    ...PARAM_FLAGS,
  },
  Effect.fn("perf")(function* (values) {
    const { file, ms, windows } = values;
    const under = values["fail-under"];

    if (!(ms > 0)) {
      return yield* usage(`--ms needs a positive number of milliseconds, got ${ms}.`);
    }

    if (!(windows > 0)) {
      return yield* usage(`--windows needs a positive whole number, got ${windows}.`);
    }

    if (under !== undefined && !(under > 0)) {
      return yield* usage(`--fail-under needs a positive fps, got ${under}.`);
    }

    const built = yield* build(file, values);

    yield* warnAll(built.warnings);

    if (!values.json) {
      yield* warnAll(validateSvg(built.svg).warnings);
    }

    const result = yield* attempt(() =>
      measurePerf(built.svg, {
        ms,
        windows,
        scheme: values["color-scheme"],
        duration: built.scene?.duration,
        loops: built.scene?.loop,
      }),
    );

    yield* Console.log(values.json ? JSON.stringify({ file, ...result }) : formatPerf(result));

    if (under !== undefined && result.fps < under) {
      if (!values.json) {
        yield* Console.error(
          `${file}: ${result.fps.toFixed(1)} fps is under --fail-under ${under}.`,
        );
      }

      yield* exitCode(1);
    }
  }),
).pipe(
  Command.withDescription(
    "Play the scene in headless Chromium in windows spread across its duration, and print fps, p95 frame ms, dropped %, animations per frame, main-thread ms/s (style, smil, paint), the worst task, sizes, and the slowest window with its time range.",
  ),
);
