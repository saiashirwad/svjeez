/** Read a required member of parallel arrays produced by SVG lowering. */
export const indexed = <T>(values: ReadonlyArray<T>, index: number, context: string): T => {
  const value = values[index];
  if (value === undefined) {
    throw new Error(`${context}: missing entry ${index}.`);
  }
  return value;
};
