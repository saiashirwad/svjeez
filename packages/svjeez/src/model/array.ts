/** Read a required element, checking the index/length invariant at the boundary. */
export const itemAt = <T>(values: ArrayLike<T>, index: number): T => {
  const value = values[index];

  if (value === undefined) {
    throw new RangeError(`Expected a value at index ${index} in ${values.length} elements`);
  }

  return value;
};

export const lastOf = <T>(values: ArrayLike<T>): T => itemAt(values, values.length - 1);
