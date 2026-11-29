import { Console, Effect } from "effect";
import { Command } from "effect/cli";
import { validateSvg } from "../svg/validate";
import { PARAM_FLAGS, out, sceneFile, toggle } from "./flags";
import { build } from "./load";
import { warnAll, write, writeOut } from "./runtime";

export const svg = Command.make(
  "svg",
  {
    file: sceneFile,
    out: out("the file to write; without it, the SVG goes to stdout"),
    json: toggle(
      "json",
      "print { svg, warnings, lanes }: the SVG, its warnings and every animated lane, in scene seconds",
    ),
    ...PARAM_FLAGS,
  },
  Effect.fn("svg")(function* (values) {
    const built = yield* build(values.file, values, values.json);
    const warnings = [...built.warnings, ...validateSvg(built.svg).warnings];

    if (!values.json) {
      yield* warnAll(warnings);
    }

    if (values.out) {
      yield* writeOut(values.out, built.svg);
    }

    if (values.json) {
      yield* Console.log(
        JSON.stringify({
          svg: built.svg,
          warnings,
          lanes: built.lanes,
          ...(built.scene && { clock: { duration: built.scene.duration, loop: built.scene.loop } }),
        }),
      );
    } else if (!values.out) {
      yield* write(built.svg);
    }
  }),
).pipe(Command.withDescription("Render a scene to one SVG file, or to stdout."));
