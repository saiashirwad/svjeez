import { BunRuntime } from "@effect/platform-bun";
import { tmpdir } from "node:os";
import { Effect, FileSystem, Path, Stdio } from "effect";
import { Argument, Command } from "effect/cli";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { Exited, ScriptError } from "./errors.ts";
import { layer as services } from "./services.ts";

const svjeez = Effect.fn("svjeez")(function* (
  command: string,
  scene: string,
  rest: ReadonlyArray<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = path.join(import.meta.dirname, "..");
  const examples = path.join(root, "examples");
  const site = path.join(root, "site");
  const scenes = path.join(site, "src/scenes");
  const name = scene.replace(/^site:/, "");

  // Scenes are .ts; .tsx stays for films whose app code is React.
  const inDir = (dir: string) => [
    path.join(dir, `${name}.ts`),
    path.join(dir, `${name}.tsx`),
    path.join(dir, name, "index.ts"),
    path.join(dir, name, "index.tsx"),
  ];

  const tried = scene.startsWith("site:")
    ? inDir(scenes)
    : [path.resolve(name), ...inDir(examples), path.join(examples, name), ...inDir(scenes)];

  const file = yield* Effect.findFirst(
    tried.filter((file) => /\.(tsx?|jsx?|svg)$/.test(file)),
    fs.exists,
  ).pipe(
    Effect.flatMap(
      Effect.fromOption(
        () =>
          new ScriptError({ message: `No scene called "${scene}". Tried ${tried.join(", ")}.` }),
      ),
    ),
  );

  const flags = rest.map((arg, i) =>
    ["--out", "-o", "--params"].includes(rest[i - 1] ?? "") ? path.resolve(arg) : arg,
  );

  const out =
    command === "frames" && !rest.some((arg) => arg === "--out" || arg === "-o")
      ? ["--out", path.join(tmpdir(), "svjeez", path.basename(name.replace(/\.tsx?$/, "")))]
      : [];

  const code = yield* spawner.exitCode(
    ChildProcess.make({
      cwd: [examples, site].find((dir) => file.startsWith(dir + path.sep)) ?? path.dirname(file),
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
    })`bun --conditions @svjeez/source ${path.join(root, "packages/svjeez/src/cli.ts")} ${command} ${file} ${flags} ${out}`,
  );

  if (code !== 0) {
    return yield* new Exited({ code });
  }
});

const COMMANDS = ["svg", "dev", "check", "frames", "perf", "video"];

/** Everything after the scene is the svjeez CLI's, so `bun scene svg pendulum --out x.svg` needs no `--`. */
const separated = (args: ReadonlyArray<string>): ReadonlyArray<string> => {
  const [command = "", scene = "-", ...rest] = args;

  return COMMANDS.includes(command) && !scene.startsWith("-") && rest[0] !== "--"
    ? [command, scene, "--", ...rest]
    : args;
};

const root = Command.make("scene").pipe(
  Command.withDescription(
    `Runs the svjeez CLI from source on one scene. frames writes to ${tmpdir()}/svjeez/<scene> unless you pass --out.`,
  ),
  Command.withSubcommands(
    COMMANDS.map((command) =>
      Command.make(command, {
        scene: Argument.String("scene").pipe(
          Argument.withDescription(
            "an example name (pendulum, readme/hero, mermaid-types/pie), site:<name> for site/src/scenes, or a path",
          ),
        ),
        flags: Argument.String("flags").pipe(
          Argument.variadic(),
          Argument.withDescription(
            `flags for svjeez ${command}; see bun scene ${command} <scene> --help`,
          ),
        ),
      }).pipe(
        Command.withDescription(`svjeez ${command} <scene> [flags]`),
        Command.withHandler(({ scene, flags }) => svjeez(command, scene, flags)),
      ),
    ),
  ),
);

Stdio.Stdio.use(({ args }) =>
  Effect.flatMap(args, (given) => Command.runWith(root, { version: "internal" })(separated(given))),
).pipe(Effect.provide(services), BunRuntime.runMain);
