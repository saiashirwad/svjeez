#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Cause, Console, Effect, FileSystem, Layer, Option, Runtime, Schema, Stdio } from "effect";
import { CliConfig, CliOutput, Command, GlobalFlag, TerminalCapabilities } from "effect/cli";
import { check } from "./cli/check";
import { dev } from "./cli/dev";
import { frames } from "./cli/frames";
import { perf } from "./cli/perf";
import { Entry } from "./cli/runtime";
import { skill } from "./cli/skill";
import { svg } from "./cli/svg";
import { video } from "./cli/video";
import { hostOf } from "./host";

const host = hostOf();

const PackageVersion = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));

/** The host's version, else this package's: package.json sits beside the bundle, or one folder up from src. */
const versionOf = Effect.gen(function* () {
  if (host.version) {
    return host.version;
  }

  const fs = yield* FileSystem.FileSystem;

  for (const at of ["./package.json", "../package.json"]) {
    const read = yield* fs
      .readFileString(fileURLToPath(new URL(at, import.meta.url)))
      .pipe(Effect.flatMap(Schema.decodeUnknownEffect(PackageVersion)), Effect.option);

    if (Option.isSome(read)) {
      return read.value.version;
    }
  }

  return "unknown";
});

/** Host types its commands loosely to keep effect out of svjeez's published types; they need only what Command.run gives. */
type HostCommand = Command.Command<
  string,
  unknown,
  Record<never, never>,
  unknown,
  Command.Environment
>;

const isHostCommand = (command: unknown): command is HostCommand => Command.isCommand(command);

const hostCommands = (host.commands ?? []).map((command) => {
  if (!isHostCommand(command)) {
    throw new TypeError("Host.commands holds something that is not an effect/cli Command.");
  }

  return command;
});

const svjeez = Command.make("svjeez").pipe(
  Command.withDescription(
    "Animated SVGs in TypeScript: one file out, no JavaScript. Each command takes a scene file and prints what it made.",
  ),
  Command.withSubcommands([
    svg,
    dev,
    frames,
    check,
    perf,
    video,
    skill,
    Command.make("version", {}, () => Effect.flatMap(versionOf, Console.log)).pipe(
      Command.withDescription("Print the svjeez version."),
    ),
    ...hostCommands,
  ]),
);

/** Help that comes with a mistake in the invocation goes to stderr, so stdout carries only what a command prints. */
const presenter = CliOutput.layerPresenter({
  present: (event) =>
    event._tag === "InvalidInvocation"
      ? Effect.gen(function* () {
          const formatter = yield* CliOutput.Formatter;
          yield* Console.error(formatter.formatHelpDoc(event.helpDoc));
          yield* Console.error(formatter.formatErrors(event.errors));
        })
      : CliOutput.defaultPresenter.present(event),
});

/** A usage error prints as its message alone, one line a person or a parent process (dev) can show as it is. */
const formatter = Layer.effect(CliOutput.Formatter)(
  Effect.gen(function* () {
    const { canColor } = yield* TerminalCapabilities.TerminalCapabilities;

    const base = CliOutput.defaultFormatter({ colors: canColor });

    return {
      formatHelpDoc: base.formatHelpDoc,
      formatCliError: base.formatCliError,
      formatError: (error) => error.message,
      formatVersion: base.formatVersion,
      formatErrors: base.formatErrors,
    };
  }),
);

const isReported = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  Runtime.errorReported in error &&
  error[Runtime.errorReported] === false;

/**
 * Writes an unexpected failure's stack to stderr, so stdout stays the command's output. Command.run has already shown
 * its own errors (help with what was wrong, usage messages), and an Exited run has nothing to add.
 */
const reportUnexpected = Effect.tapCause((cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause);

  return Cause.hasInterruptsOnly(cause) || isReported(error)
    ? Effect.void
    : Console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
});

const main = Effect.gen(function* () {
  const version = yield* versionOf;
  const args = yield* Stdio.Stdio.use(({ args }) => args);
  const [first, ...rest] = args;

  yield* Command.runWith(svjeez, { version })(first === "help" ? ["--help", ...rest] : args);
});

main.pipe(
  reportUnexpected,
  Effect.provideService(Entry, {
    file: import.meta.filename,
    skills: fileURLToPath(new URL("../skills", import.meta.url)),
  }),
  Effect.provide(
    Layer.mergeAll(
      NodeServices.layer,
      presenter,
      formatter,
      CliConfig.layer({ builtIns: [GlobalFlag.Help, GlobalFlag.Version] }),
    ),
  ),
  NodeRuntime.runMain({ disableErrorReporting: true }),
);
