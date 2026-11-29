import { join, relative, resolve } from "node:path";
import { Console, Effect, FileSystem } from "effect";
import { Command, Flag } from "effect/cli";
import { hostOf } from "../host";
import { toggle } from "./flags";
import { Entry, attempt, write, writeOut } from "./runtime";

export const skill = Command.make(
  "skill",
  {
    install: toggle(
      "install",
      "copy the svjeez and svjeez-taste skills into --dir instead of printing",
    ),
    dir: Flag.String("dir").pipe(
      Flag.withDefault(join(".claude", "skills")),
      Flag.withDescription("where --install puts the skills, such as .agents/skills"),
    ),
  },
  Effect.fn("skill")(function* (values) {
    const fs = yield* FileSystem.FileSystem;
    const { skills } = yield* Entry;
    const shipped = hostOf().skill;
    const carried = shipped ? yield* attempt(shipped) : undefined;

    if (!values.install) {
      return yield* write(
        carried?.get("svjeez/SKILL.md") ??
          carried?.get("SKILL.md") ??
          (yield* fs.readFileString(join(skills, "svjeez", "SKILL.md"))),
      );
    }

    const root = resolve(values.dir);

    if (carried) {
      const base = carried.has("svjeez/SKILL.md") ? root : join(root, "svjeez");

      yield* Effect.forEach(carried, ([path, data]) => writeOut(join(base, path), data), {
        discard: true,
      });
    } else {
      const names = yield* fs.readDirectory(skills);

      yield* Effect.forEach(
        names,
        (name) =>
          Effect.gen(function* () {
            if ((yield* fs.stat(join(skills, name))).type === "Directory") {
              yield* fs.copy(join(skills, name), join(root, name), { overwrite: true });
            }
          }),
        { discard: true },
      );
    }

    yield* Console.log(`installed the svjeez skills in ${relative(process.cwd(), root) || "."}`);
  }),
).pipe(
  Command.withDescription(
    "Print the agent skill for writing svjeez scenes, or install it with --install.",
  ),
);
