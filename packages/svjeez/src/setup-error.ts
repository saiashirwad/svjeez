/** Something the user has to install before a command can run; its message says what to run, so it needs no stack. */
export class SetupError extends Error {
  override readonly name = "SetupError";
}

export const isSetupError = (error: unknown): error is SetupError =>
  error instanceof Error && error.name === "SetupError";
