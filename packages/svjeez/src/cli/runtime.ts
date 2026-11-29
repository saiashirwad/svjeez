import { dirname } from "node:path";
import { Console, Context, Data, Effect, FileSystem, Runtime, Stdio, Stream } from "effect";
import { CliError } from "effect/cli";
import { startTrace, stopTrace } from "../svg/traced";
import { isUsageError } from "../usage-error";

/** Where the running CLI lives: its entry file, run again by dev and the Bun fallback, and the skills shipped beside it. */
export class Entry extends Context.Service<
  Entry,
  { readonly file: string; readonly skills: string }
>()("svjeez/cli/Entry") {}

/** A failure the caller fixes. Command.run prints its message alone, without a stack. */
export const usage = (message: string): CliError.UserError =>
  new CliError.UserError({ cause: message });

/** Ends the run with this exit code, its output already written. */
export class Exited extends Data.TaggedError("Exited")<{ readonly code: number }> {
  override get [Runtime.errorExitCode]() {
    return this.code;
  }

  readonly [Runtime.errorReported] = false;
}

/**
 * Runs code that only has a promise API. A UsageError it rejects with is the caller's to fix; anything else is a
 * defect, reported with its stack.
 */
export const attempt = <A>(evaluate: () => PromiseLike<A>): Effect.Effect<A, CliError.UserError> =>
  Effect.promise(evaluate).pipe(
    Effect.catchDefect((defect) =>
      isUsageError(defect)
        ? Effect.fail(new CliError.UserError({ cause: defect }))
        : Effect.die(defect),
    ),
  );

/** Writes text or bytes to stdout as they are, with no newline added. */
export const write = (data: string | Uint8Array) =>
  Stdio.Stdio.use((stdio) => Stream.run(Stream.make(data), stdio.stdout()));

export const warnAll = (warnings: ReadonlyArray<string>) =>
  Effect.forEach(warnings, (warning) => Console.error(`warning: ${warning}`), { discard: true });

/** Writes a file, making its folder first. */
export const writeOut = Effect.fn("writeOut")(function* (path: string, data: string | Uint8Array) {
  const fs = yield* FileSystem.FileSystem;

  yield* fs.makeDirectory(dirname(path), { recursive: true });
  yield* typeof data === "string" ? fs.writeFileString(path, data) : fs.writeFile(path, data);
});

/** Sets the exit code without ending the run, so everything already printed reaches a pipe. */
export const exitCode = (code: number) =>
  Effect.sync(() => {
    process.exitCode = code;
  });

/** Records where scene nodes are authored while the effect runs. */
export const traced =
  (trace: Parameters<typeof startTrace>[0]) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.acquireUseRelease(
      Effect.sync(() => startTrace(trace)),
      () => effect,
      () => Effect.sync(stopTrace),
    );
