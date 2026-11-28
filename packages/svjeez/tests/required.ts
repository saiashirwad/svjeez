/** Assert a fixture produced the value the remainder of the test exercises. */
export const required = <T>(value: T | null | undefined): T => {
  if (value === null || value === undefined) {
    throw new Error("Expected a required fixture value to be present");
  }
  return value;
};
