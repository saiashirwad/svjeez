/**
 * Something the caller has to change, an input or a package to install. Its message says what, so the CLI shows it
 * without a stack.
 */
export class UsageError extends Error {
  override readonly name = "UsageError";
}

/** Matches by name too, so a UsageError from another copy of svjeez (a bundle, the binary) still counts. */
export const isUsageError = (error: unknown): error is UsageError =>
  error instanceof Error && error.name === "UsageError";
