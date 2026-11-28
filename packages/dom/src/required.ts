/** Checks an internal invariant at the point where a value is needed. */
export const required = <T>(value: T | null | undefined, context: string): T => {
  if (value === undefined || value === null) {
    throw new Error(`svjeez/dom: missing ${context}`);
  }
  return value;
};
