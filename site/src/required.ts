/** Resolve a value whose presence is required by the scene or page setup. */
export const required = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) {
    throw new Error("Expected a required page value to be present");
  }
  return value;
};
