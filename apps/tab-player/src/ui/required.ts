/** Resolve a value whose presence is required by an example's setup. */
export const required = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) {
    throw new Error("Expected a required example value to be present");
  }
  return value;
};
